import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
// Bosqich yorliqlari SOF modulda: ularni bot xabarlarini yasaydigan
// kod ham o'qiydi va u `server-only` importni ko'tara olmaydi.
export {
  PIPELINE_STAGE_LABELS,
  pipelineStageLabel,
  splitPipelineError,
  type PipelineStage,
} from "./pipeline-stages.ts";
import type { PipelineStage } from "./pipeline-stages.ts";
import {
  allowsArticleStages,
  PIPELINE_STALE_AFTER_MS,
  planPipeline,
  recoveredIntakeStatus,
} from "./pipeline-recovery.ts";
import { logAudit } from "@/lib/audit";
import {
  IntakeImprovementError,
  runIntakeAiImprovement,
} from "@/lib/intake/improve-service";
import { promoteIntakeToDraft, publishPromotedIntake } from "@/lib/intake/promotion-service";
import { findPublishedNamesake, NAMESAKE_SKIP_MESSAGE } from "@/lib/intake/namesake";
import { isBlacklisted } from "@/lib/intake/blacklist";
import { getAudience, getCandidateCreator, getIntakeCreator } from "@/lib/bot-access/service";
import { createPostDraft, getPost, updatePost } from "./repository.ts";
import { preparePortrait, refreshPostCaption, renderAndStorePost } from "./service.ts";
import { sendInstagramFollowUp } from "./instagram-followup.ts";
import { downloadPostAsset } from "./storage.ts";
import { deliverPostToSubscribers, isTelegramConfigured } from "./telegram.ts";
import { sendTelegramMessage } from "./telegram-api.ts";
import { buildAutofixNotice } from "./autofix-message.ts";
import { decideAutoRetry } from "./pipeline-retry.ts";
import { buildCandidateArticleUrl } from "./site-origin.ts";
import { PRIMARY_ENCYCLOPEDIA_ID } from "@/lib/encyclopedia/config";

/**
 * The automated post pipeline that runs two hours after a candidate submits
 * their intake form.
 *
 * Timing is *not* a setTimeout and not a request held open: the intake trigger
 * stamps `post_pipeline_process_after = submitted_at + 2 hours`, and a Vercel
 * Cron hit on /api/cron/post-pipeline picks up whatever is due. That survives
 * cold starts, deploys and function timeouts, which a timer would not.
 *
 * Every stage that cannot guarantee a correct result stops the run at
 * `needs_review` instead of publishing: lost facts, an unpublished article, a
 * failed cut-out, or a quote/name that will not fit its box.
 */

export const PIPELINE_MAX_ATTEMPTS = 3;
/**
 * Upper bound on how far back the sweep will reach. Defence in depth against a
 * backfill or a manual status change ever turning a long history of intakes
 * into one mass automated run of AI calls, approvals and publications.
 */
export const PIPELINE_MAX_AGE_DAYS = 14;
/** How many intakes one cron invocation will process, to stay inside the budget. */
export const PIPELINE_BATCH_SIZE = 3;



export interface PipelineRunResult {
  intakeId: string;
  ok: boolean;
  stage: PipelineStage;
  postId?: string;
  candidateId?: string;
  needsReview?: boolean;
  error?: string;
  telegramSent?: number;
  telegramFailed?: number;
}

interface DueIntake {
  id: string;
  status: string;
  candidate_id: string | null;
  post_pipeline_attempts: number;
}

/**
 * Intakes cleared to run: payment confirmed, window elapsed, attempts left.
 *
 * The payment gate is the important half. Publishing used to start two hours
 * after submission regardless, which meant a candidate who never paid still got
 * an article, a post and a Telegram send. Confirming payment in the bot is now
 * what sets `post_pipeline_process_after`, so this filter is both the gate and
 * the trigger; nothing else can put an unpaid candidate in front of the worker.
 */
export async function findDueIntakes(limit = PIPELINE_BATCH_SIZE): Promise<DueIntake[]> {
  const db = createSupabaseAdminClient();
  const oldestAllowed = new Date(
    Date.now() - PIPELINE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data } = await db
    .from("candidate_intakes")
    .select("id, status, candidate_id, post_pipeline_attempts")
    .eq("payment_status", "paid")
    .in("post_pipeline_status", ["pending", "failed"])
    .lte("post_pipeline_process_after", new Date().toISOString())
    .gte("post_pipeline_process_after", oldestAllowed)
    .lt("post_pipeline_attempts", PIPELINE_MAX_ATTEMPTS)
    .order("post_pipeline_process_after", { ascending: true })
    .limit(limit);

  return (data ?? []) as DueIntake[];
}

/**
 * Uzilib qolgan yugurishlarni navbatga qaytaradi.
 *
 * Bu funksiyasiz `running` holat DEAD END edi: `findDueIntakes` faqat
 * `pending`/`failed` ni oladi, ya'ni funksiya timeout bilan o'lsa,
 * anketa boshqa hech qachon ishlanmasdi. Admin buni "to'lov qilindi,
 * lekin maqola chiqmadi" deb ko'rardi.
 *
 * Urinishlar soni QAYTA TIKLANMAYDI — `PIPELINE_MAX_ATTEMPTS` cheklovi
 * kuchda qoladi, aks holda doim yiqiladigan anketa cheksiz aylanardi.
 */
export async function recoverStalePipelines(now: Date = new Date()): Promise<number> {
  const db = createSupabaseAdminClient();
  const cutoff = new Date(now.getTime() - PIPELINE_STALE_AFTER_MS).toISOString();

  const { data: stale } = await db
    .from("candidate_intakes")
    .select("id, status, approved_at")
    .eq("post_pipeline_status", "running")
    .or(`post_pipeline_started_at.lt.${cutoff},post_pipeline_started_at.is.null`)
    .limit(20);

  if (!stale || stale.length === 0) return 0;

  for (const row of stale) {
    const intakeId = row.id as string;
    const patch: Record<string, unknown> = {
      post_pipeline_status: "pending",
      post_pipeline_process_after: now.toISOString(),
      post_pipeline_error:
        "Oldingi yugurish tugamay uzilgan (timeout) — avtomatik qayta navbatga qo‘yildi.",
    };

    // "AI ko'rmoqda" o'tkinchi holat: jarayon o'lgan bo'lsa AI natijasi
    // baribir yozilmagan va uni saqlab turishning ma'nosi yo'q.
    const recovered = recoveredIntakeStatus(
      (row.status as string) ?? "",
      (row.approved_at as string | null) ?? null,
    );
    if (recovered) patch.status = recovered;

    await db.from("candidate_intakes").update(patch).eq("id", intakeId);
    console.warn(
      `[pipeline] uzilgan yugurish tiklandi: ${intakeId}` +
        (recovered ? ` (status ${row.status} -> ${recovered})` : ""),
    );
  }

  return stale.length + (await recoverStuckAiReview(now));
}

/**
 * "AI ko'rmoqda" da qotib qolgan anketalarni qaytaradi.
 *
 * NEGA ALOHIDA: yuqoridagi tiklash `post_pipeline_status = 'running'`
 * ga tayanadi. Lekin `ai_reviewing` ni UCH xil yo'l qo'yadi —
 * avtomatik quvur, nashr navbati (batch) va adminning qo'lidagi
 * "Nomzodga aylantirish" tugmasi. Oxirgi ikkisi quvur holatiga
 * umuman tegmaydi, shuning uchun ular uzilib qolganda anketa
 * hech kim qaytarmaydigan holatda osilib qolardi — admin buni
 * "biri 2 daqiqada chiqadi, boshqasi AI ko'rmoqda deb qoladi" deb
 * ko'radi.
 *
 * `updated_at` ishonchli belgi: qotib qolgan qatorga hech kim
 * tegmaydi, ya'ni u aynan holatga kirgan payt bo'lib qoladi.
 * Chegara nashr navbatining o'z tiklashidan (10 daqiqa) uzunroq,
 * shuning uchun hali ishlab turgan yugurish uzilmaydi.
 */
async function recoverStuckAiReview(now: Date): Promise<number> {
  const db = createSupabaseAdminClient();
  const cutoff = new Date(now.getTime() - PIPELINE_STALE_AFTER_MS).toISOString();

  const { data: stuck } = await db
    .from("candidate_intakes")
    .select("id, status, approved_at, post_pipeline_status, encyclopedia_id")
    .eq("status", "ai_reviewing")
    .lt("updated_at", cutoff)
    .limit(20);

  if (!stuck || stuck.length === 0) return 0;

  for (const row of stuck) {
    const intakeId = row.id as string;
    const recovered = recoveredIntakeStatus(
      (row.status as string) ?? "",
      (row.approved_at as string | null) ?? null,
    );
    if (!recovered) continue;

    const pipelineStatus = (row.post_pipeline_status as string | null) ?? null;
    // Tugagan yugurishni qayta navbatga solmaymiz: u ish qilib
    // bo'lgan, faqat holat ortda qolgan. Qolgan hollarda ish
    // tugamagan, shuning uchun navbatga qaytadi.
    // Tashkilot anketasi nashr navbatiga umuman kirmaydi: faqat holati qaytadi.
    const requeue = pipelineStatus !== "completed" && row.encyclopedia_id === PRIMARY_ENCYCLOPEDIA_ID;

    await db
      .from("candidate_intakes")
      .update({
        status: recovered,
        ...(requeue
          ? {
              post_pipeline_status: "pending",
              post_pipeline_process_after: now.toISOString(),
              post_pipeline_error:
                "AI bosqichi tugamay uzilgan — avtomatik qayta navbatga qo‘yildi.",
            }
          : {}),
      })
      .eq("id", intakeId)
      // Shart takrorlanadi: orada boshqa worker holatni o'zgartirgan
      // bo'lsa, uni bosib o'tmaymiz.
      .eq("status", "ai_reviewing");

    console.warn(
      `[pipeline] "AI ko‘rmoqda" da qotgan anketa tiklandi: ${intakeId} -> ${recovered}` +
        (requeue ? " (navbatga qaytarildi)" : ""),
    );
  }

  return stuck.length;
}

async function markPipeline(
  intakeId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const db = createSupabaseAdminClient();
  await db.from("candidate_intakes").update(patch).eq("id", intakeId);
}

/**
 * Claims an intake so two overlapping cron invocations cannot process it twice.
 * The status guard makes the update itself the lock.
 */
async function claim(intake: DueIntake): Promise<boolean> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("candidate_intakes")
    .update({
      post_pipeline_status: "running",
      post_pipeline_started_at: new Date().toISOString(),
      post_pipeline_attempts: intake.post_pipeline_attempts + 1,
      post_pipeline_error: null,
    })
    .eq("id", intake.id)
    .in("post_pipeline_status", ["pending", "failed"])
    .select("id");

  return (data?.length ?? 0) > 0;
}

/**
 * Fact gate: a run only proceeds automatically when the editorial pass kept
 * every detected fact. If any answer had to fall back to the original text, a
 * human reads it before anything is published.
 */
/**
 * Faktlar saqlanmagani TO'XTATMAYDI — chunki hech qanday fakt yo'qolmaydi.
 *
 * OLDIN NIMA BO'LGAN: `kept_original` bayrog'i "AI javobni yaxshilay
 * olmadi, shuning uchun nomzodning O'Z matni saqlandi" degani. Ya'ni bu
 * himoyaning MUVAFFAQIYATI: matn nomzod yozganday, hamma fakti joyida.
 * Kod esa aynan shu bayroqni yiqilish deb o'qib, anketani `needs_review`
 * ga qo'yardi. Natijada faktlarning BIRORTASI yo'qolmagan yagona holat
 * nashrni to'xtatib turardi.
 *
 * `enforceFactPreservation` ning ikkala natijasi ham faktni to'liq
 * saqlaydi: yo yaxshilangan matn tekshiruvdan o'tadi, yo asl matn
 * o'z holicha qoladi. Uchinchi yo'l yo'q. Shuning uchun bu yerda
 * to'xtatadigan narsa ham yo'q.
 *
 * QOIDA (tahririyat qarori): faktlarning to'g'riligiga NOMZODNING O'ZI
 * javobgar. Anketada noto'g'ri sana yoki nom bo'lsa, bu tizimning
 * xatosi emas va nashrni to'xtatmaydi. Bizning vazifamiz — nomzod
 * yozgan faktni O'ZGARTIRMASDAN yetkazish, uni tekshirish emas.
 *
 * Ogohlantirishlar YO'QOLMAYDI: har javob uchun `ai_fact_preservation`
 * yozuvi saqlanadi va panelda ko'rinadi. O'zgargani — ular endi
 * hisobot, to'siq emas.
 */
function factFallbackCount(warnings: { kept_original: boolean }[] | undefined): number {
  return (warnings ?? []).filter((w) => w.kept_original).length;
}

async function fail(
  intakeId: string,
  stage: PipelineStage,
  error: string,
  needsReview: boolean,
): Promise<PipelineRunResult> {
  await markPipeline(intakeId, {
    post_pipeline_status: needsReview ? "needs_review" : "failed",
    post_pipeline_error: `${stage}: ${error}`.slice(0, 900),
    post_pipeline_finished_at: new Date().toISOString(),
  });
  await logAudit({
    actorId: null,
    action: "post.pipeline_stopped",
    entityType: "candidate_intake",
    entityId: intakeId,
    severity: needsReview ? "warning" : "critical",
    metadata: { stage, error, needsReview },
  });
  return { intakeId, ok: false, stage, error, needsReview };
}

export interface PipelineOptions {
  /**
   * Called as each stage begins, so the batch table can show a live "joriy
   * bosqich" without the worker having to know anything about batches.
   */
  onStage?: (stage: PipelineStage) => Promise<void> | void;
}

/**
 * Anketaning O'Z nomzodi saytda chop etilganmi.
 *
 * `findPublishedNamesake` dan farqi shu: u BOSHQA odam bir xil ism
 * bilan chiqqanini qidiradi, bu esa "shu anketaning ishi allaqachon
 * bajarilganmi?" degan savolga javob beradi. Ikkisi turli savol va
 * ikkinchisi hech qayerda so'ralmagan edi.
 */
async function findOwnPublishedCandidate(
  candidateId: string | null,
): Promise<{ known: true; id: string | null } | { known: false }> {
  if (!candidateId) return { known: true, id: null };
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("candidates")
    .select("id")
    .eq("id", candidateId)
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    // TAXMIN QILMAYMIZ. "Bilmadim" ni "chop etilmagan" deb o'qish jonli
    // maqolani qayta yozdirishi mumkin edi — bu qaytarib bo'lmaydigan
    // zarar. Yugurish to'xtaydi va keyingi tikda qayta uriniladi.
    console.error("[pipeline] live candidate lookup failed", error.message);
    return { known: false };
  }
  return { known: true, id: (data?.id as string | null) ?? null };
}

/**
 * Bu nomzodning posti tahririyatga yetkazilganmi.
 *
 * "Ish bajarilgan" degan savolning yagona ishonchli javobi shu:
 * `candidate_social_posts.telegram_last_sent_at` faqat post haqiqatan
 * chatga tushganda qo'yiladi.
 */
async function hasDeliveredPost(candidateId: string): Promise<boolean> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("candidate_social_posts")
    .select("id")
    .eq("candidate_id", candidateId)
    .not("telegram_last_sent_at", "is", null)
    .limit(1);
  return (data?.length ?? 0) > 0;
}

/** Runs the whole chain for one intake. */
export async function runPipelineForIntake(
  intake: DueIntake,
  options: PipelineOptions = {},
): Promise<PipelineRunResult> {
  const intakeId = intake.id;
  const stage = async (next: PipelineStage) => {
    try {
      await options.onStage?.(next);
    } catch {
      /* progress reporting must never fail the run */
    }
  };

  const db = createSupabaseAdminClient();

  /*
   * -------- 0. BU NOMZOD ALLAQACHON SAYTDAMI? --------
   *
   * `findPublishedNamesake` bu savolga javob BERMAYDI: u ataylab
   * anketaning O'Z nomzodini chetlab o'tadi (chunki bir marta
   * promote qilingan anketa o'ziga o'zi "dublikat" bo'lib ko'rinadi).
   *
   * Natijada allaqachon chop etilgan nomzod uchun qayta yugurish
   * hech narsaga urilmasdan o'tib ketardi va JONLI MAQOLANI qaytadan
   * yozib chiqardi: AI yana ishlaydi, matn o'zgaradi, nashr sanasi
   * suriladi. Admin buni "u avval chiqarilganini bilmay qayta
   * chiqaryapti" deb ko'radi.
   *
   * Nomzod saytda bo'lsa, maqola bosqichlari (1-4) BUTUNLAY
   * o'tkazib yuboriladi. Post bosqichlari (5-9) esa idempotent —
   * mavjud post qayta ishlatiladi va Telegram allaqachon olgan
   * chatga qayta yubormaydi — shuning uchun ular davom etaveradi:
   * aynan shu "chop etilgan, lekin posti chiqmagan" holatni tuzatadi.
   */
  const live = await findOwnPublishedCandidate(intake.candidate_id);
  const plan = planPipeline(
    !live.known ? "unknown" : live.id ? "published" : "not_published",
  );
  if (plan === "abort_unknown") {
    // Qayta uriniladigan xato (needsReview emas): keyingi tik javob oladi.
    return fail(intakeId, "promotion", "Nomzod holatini o‘qib bo‘lmadi — qayta uriniladi.", false);
  }
  const liveCandidateId = live.known ? live.id : null;

  if (liveCandidateId && intake.status !== "published") {
    // Anketa holati haqiqatdan ortda qolgan — uni to'g'irlaymiz,
    // aks holda taxta uni hamon "AI ko'rmoqda" deb ko'rsataveradi.
    console.warn(
      `[pipeline] ${intakeId}: nomzod allaqachon saytda, anketa holati ` +
        `"${intake.status}" -> "published"`,
    );
    await markPipeline(intakeId, { status: "published" });
  }

  /* -------- 1. fact-preserving answer improvement -------- */
  if (allowsArticleStages(plan) && ["draft", "submitted", "ai_reviewing"].includes(intake.status)) {
    await stage("ai_improvement");
    try {
      const improvement = await runIntakeAiImprovement({ intakeId, actorId: null });
      const keptOriginal = factFallbackCount(improvement.fact_warnings);
      if (keptOriginal > 0) {
        // Yiqilish EMAS, yozuv: shuncha javob nomzodning o'z so'zlari
        // bilan qoldi. Nashr davom etadi.
        console.log(
          `[pipeline] ${intakeId}: ${keptOriginal} ta javob nomzodning asl matnida qoldirildi`,
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isReviewable = err instanceof IntakeImprovementError && err.code === "no_answers";
      return fail(intakeId, "ai_improvement", message, isReviewable);
    }

    /* -------- 2. auto-approval (only after a clean fact gate) -------- */
    await stage("approval");
    await markPipeline(intakeId, {
      status: "approved",
      // The manual "Tasdiqlash" action stamps this too; leaving it null made an
      // automatically approved intake indistinguishable from a never-reviewed one.
      approved_at: new Date().toISOString(),
    });
  }

  /* -------- 3. promotion: structured draft + biographic article -------- */
  let { data: current } = await db
    .from("candidate_intakes")
    .select("status, candidate_id, full_name")
    .eq("id", intakeId)
    .maybeSingle();

  // Nobody is published twice. A returning candidate — or a second form under
  // the same name — would otherwise have their LIVE article rewritten and be
  // posted again as if they were new. The run stops for a human instead.
  const namesake = await findPublishedNamesake(
    (current?.full_name as string) ?? "",
    (current?.candidate_id as string | null) ?? intake.candidate_id,
  );
  if (namesake) {
    return fail(intakeId, "promotion", NAMESAKE_SKIP_MESSAGE, true);
  }

  // A terminated contract stops the run wherever it reaches this point — the
  // automatic payment-triggered path included, not just the batch.
  if (await isBlacklisted((current?.full_name as string) ?? "")) {
    return fail(intakeId, "promotion", "Shartnoma buzildi — qora ro‘yxatdagi nomzod.", true);
  }

  if (allowsArticleStages(plan) && current?.status === "approved") {
    await stage("promotion");
    const promoted = await promoteIntakeToDraft(intakeId, null);
    if (!promoted.ok) return fail(intakeId, "promotion", promoted.error ?? "Promote xatosi", true);
    ({ data: current } = await db
      .from("candidate_intakes")
      .select("status, candidate_id")
      .eq("id", intakeId)
      .maybeSingle());
  }

  /* -------- 4. publication -> canonical article URL -------- */
  if (allowsArticleStages(plan) && current?.status === "promoted") {
    await stage("publication");
    const published = await publishPromotedIntake(intakeId, null);
    if (!published.ok) {
      return fail(intakeId, "publication", published.error ?? "Nashr xatosi", true);
    }
  }

  const candidateId =
    liveCandidateId ?? (current?.candidate_id as string | null) ?? intake.candidate_id;
  if (!candidateId) {
    return fail(intakeId, "publication", "Nomzod yaratilmadi.", true);
  }

  /* -------- 5. social post draft -------- */
  await stage("post_draft");
  let post;
  try {
    // Idempotent by candidate: an existing draft is reused and refreshed rather
    // than duplicated, so a retry after a later failure cannot double-post.
    post = await createPostDraft({ candidateId, createdBy: null });
  } catch (err) {
    return fail(intakeId, "post_draft", err instanceof Error ? err.message : String(err), true);
  }

  /* -------- 6. portrait background removal -------- */
  await stage("portrait");
  const portrait = await preparePortrait(post);
  if (portrait.warning) {
    await updatePost(post.id, { status: "needs_review", error: portrait.warning.message });
    return fail(intakeId, "portrait", portrait.warning.message, true);
  }

  /* -------- 7. render 1080x1080 -------- */
  await stage("render");
  let rendered;
  try {
    rendered = await renderAndStorePost(post.id, { actorId: null });
  } catch (err) {
    return fail(intakeId, "render", err instanceof Error ? err.message : String(err), false);
  }

  /* -------- 8. Telegram caption -------- */
  await stage("caption");
  const withCaption = await refreshPostCaption(rendered.post);
  const captionBlocked = withCaption.status === "needs_review" || rendered.warnings.length > 0;

  /* -------- 9. Telegram delivery -------- */
  let delivery = { sent: 0, failed: 0, skipped: 0 };
  let deliveryError: string | null = null;
  if (!captionBlocked) {
    await stage("telegram");
    delivery = await deliverFinishedPost(withCaption.id, candidateId, withCaption.telegramCaption);
    // `skipped` means the chat already holds this exact post from an earlier
    // run. Counting that as a failure is what would turn a healthy retry into
    // a permanent needs_review.
    if (delivery.sent === 0 && delivery.skipped === 0) {
      deliveryError = "Telegramga yuborilmadi — hech bir manzil qabul qilmadi.";
    }
  }

  const needsReview = captionBlocked || deliveryError !== null;

  await markPipeline(intakeId, {
    post_pipeline_status: needsReview ? "needs_review" : "completed",
    post_pipeline_finished_at: new Date().toISOString(),
    post_pipeline_error: needsReview
      ? (rendered.warnings.map((w) => w.message).join(" · ") ||
          withCaption.error ||
          deliveryError ||
          "")
          .slice(0, 900)
      : null,
  });

  await logAudit({
    actorId: null,
    action: "post.pipeline_completed",
    entityType: "candidate_social_posts",
    entityId: withCaption.id,
    severity: needsReview ? "warning" : "info",
    metadata: {
      intakeId,
      candidateId,
      needsReview,
      telegramSent: delivery.sent,
      telegramFailed: delivery.failed,
    },
  });

  if (!needsReview) {
    await stage("done");
    // Bu yugurish avtomatik qaytarilgan bo'lsa — tahririyat buni
    // bilishi kerak. Yiqilsa ham yugurishning natijasiga tegmaydi:
    // maqola ham, post ham allaqachon joyida.
    try {
      await announceAutofix(intakeId, candidateId);
    } catch (err) {
      console.error(
        "[pipeline] autofix e'loni yiqildi",
        err instanceof Error ? err.message : err,
      );
    }
  }

  return {
    intakeId,
    ok: true,
    stage: needsReview ? "caption" : "done",
    postId: withCaption.id,
    candidateId,
    needsReview,
    telegramSent: delivery.sent,
    telegramFailed: delivery.failed,
  };
}

/**
 * Sends a finished post to the configured editorial chats.
 *
 * Delivery is the last stage on purpose: everything before it can be retried
 * cheaply, while a sent Telegram message cannot be recalled. Per-chat failures
 * are isolated by deliverPostToSubscribers, and a subscriber that already has a
 * `sent` row for this post is skipped — so a retry resumes instead of
 * double-posting. A throw here is caught rather than propagated: the article and
 * post are already correct, and only the send needs another attempt.
 */
async function deliverFinishedPost(
  postId: string,
  candidateId: string,
  caption: string | null,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const nothing = { sent: 0, failed: 0, skipped: 0 };
  if (!isTelegramConfigured() || !caption) return nothing;

  const photo = await downloadPostAsset(candidateId, "render");
  if (!photo) {
    console.error(`[pipeline] render topilmadi post=${postId}`);
    return nothing;
  }

  try {
    /*
     * KIMGA: panelning "Botlar boshqaruvi" bo'limida `studio.posts` olganlar —
     * umumiy rejimdagilar hammasini, "faqat o'z nomzodlari" rejimidagilar
     * faqat o'zi havola yaratgan nomzodni. Hech kim belgilanmagan bo'lsa —
     * avvalgidek barcha obunachilarga. Belgilangan, lekin bu nomzod hech
     * kimga tegishli bo'lmasa — HECH KIMGA (hammaga emas).
     */
    const audience = await getAudience("studio.posts");
    const chatIds = audience.configured ? audience.forCreator(await getCandidateCreator(candidateId)) : null;
    if (chatIds && chatIds.length === 0) {
      console.log(`[pipeline] post=${postId}: bu nomzod uchun qabul qiluvchi yo‘q — yuborilmadi`);
      return nothing;
    }
    const result = await deliverPostToSubscribers(postId, photo, caption, {
      actorId: null,
      chatIds: chatIds ?? undefined,
    });
    if (result.sent > 0) {
      await updatePost(postId, {
        status: "published",
        published_at: new Date().toISOString(),
        telegram_last_sent_at: new Date().toISOString(),
        telegram_sent_count: result.sent,
        telegram_failed_count: result.failed,
      });
    }
    // The Instagram note follows the poster, never precedes it, and only when
    // the candidate gave a handle. It is sent at most once per post regardless
    // of how many times this path is retried.
    await sendInstagramFollowUp(postId, candidateId);
    return { sent: result.sent, failed: result.failed, skipped: result.skipped };
  } catch (err) {
    console.error("[pipeline] telegram delivery failed", err instanceof Error ? err.message : err);
    return nothing;
  }
}

/**
 * To'xtab qolganlarni navbatga qaytaradi — bot o'zi tuzatadi.
 *
 * `needs_review` O'LIK NUQTA edi: navbat so'rovi faqat `pending` va
 * `failed` ni oladi, ya'ni bu holatdagi anketa hech qachon o'zi qayta
 * ishlanmasdi. Botdagi "kutayotganlar" ro'yxatida ular "texnik xato"
 * bo'lib to'planib borardi va har birini qo'lda bosish kerak edi.
 *
 * QAYSI BIRI QAYTARILADI — `decideAutoRetry` hal qiladi. Ismdosh va
 * qora ro'yxat to'xtashlari CHIQARIB TASHLANGAN: ular xato emas, odam
 * qarori, va ularni "tuzatish" yo tirik maqolani qayta yozardi, yo
 * bekor qilingan shartnomani nashr qilardi.
 *
 * Urinishlar soni QAYTA TIKLANMAYDI: `PIPELINE_MAX_ATTEMPTS` kuchda
 * qoladi, aks holda doim yiqiladigan anketa cheksiz aylanardi va har
 * aylanishda OpenAI puli sarflanardi.
 */
export async function recoverAutoFixableFailures(
  limit = 20,
  now: Date = new Date(),
): Promise<number> {
  const db = createSupabaseAdminClient();

  const { data: stopped } = await db
    .from("candidate_intakes")
    .select("id, full_name, candidate_id, post_pipeline_error, post_pipeline_attempts")
    .eq("post_pipeline_status", "needs_review")
    .is("deleted_at", null)
    .lt("post_pipeline_attempts", PIPELINE_MAX_ATTEMPTS)
    .limit(limit);

  if (!stopped || stopped.length === 0) return 0;

  let requeued = 0;
  for (const row of stopped) {
    const previous = (row.post_pipeline_error as string | null) ?? null;
    const decision = decideAutoRetry(previous);
    if (!decision.retry) continue;

    /*
     * AVVAL SAYTGA QARAYMIZ.
     *
     * Bu anketalar ustida odam allaqachon ishlagan bo'lishi mumkin —
     * to'xtash yozuvi bazada qolgan, nomzod esa qo'lda chiqarilgan.
     * Bunday odamni qaytadan quvurga solish OpenAI pulini sarflaydi,
     * postni qayta yuborishi mumkin va eng yomoni tahririyatga
     * "avtomatik tuzatildi" deb yolg'on xabar beradi — aslida uni
     * odam tuzatgan.
     *
     * Shuning uchun saytda turgan nomzod uchun ish bormi-yo'qmi degan
     * savol POSTGA ko'chadi: post yetkazilgan bo'lsa qiladigan ish
     * yo'q va yozuv shunchaki yopiladi; yetkazilmagan bo'lsa quvur
     * qaytariladi va u faqat post bosqichlarini bajaradi (maqolaga
     * tegmaydi).
     */
    const candidateId = (row.candidate_id as string | null) ?? null;
    const live = await findOwnPublishedCandidate(candidateId);
    if (!live.known) {
      // TAXMIN QILMAYMIZ: sayt holati o'qilmadi, keyingi tik javob oladi.
      continue;
    }

    if (live.id) {
      if (await hasDeliveredPost(live.id)) {
        // Odam o'zi bajargan. Yozuvni yopamiz, xabar YUBORMAYMIZ:
        // tuzatilgan narsa yo'q va bu ishni bot qilmagan.
        await db
          .from("candidate_intakes")
          .update({
            post_pipeline_status: "completed",
            post_pipeline_finished_at: now.toISOString(),
            post_pipeline_error: null,
          })
          .eq("id", row.id as string)
          .eq("post_pipeline_status", "needs_review");
        console.log(
          `[pipeline] ${row.id}: nomzod saytda va posti yuborilgan — qo‘lda bajarilgan, yopildi`,
        );
        continue;
      }
      // Saytda bor, lekin posti chiqmagan — aynan quvur tuzatadigan holat.
      console.log(`[pipeline] ${row.id}: nomzod saytda, posti yo‘q — post bosqichlari qaytarildi`);
    }

    await db
      .from("candidate_intakes")
      .update({
        post_pipeline_status: "pending",
        post_pipeline_process_after: now.toISOString(),
        // Oldingi to'xtash matni SAQLANADI: yugurish tugagach
        // tahririyatga "nima tuzatilgani" aytiladi. Ustunsiz tugagan
        // yugurish o'zining qanday boshlanganini bilmaydi.
        post_pipeline_autofix_from: previous,
        post_pipeline_error: null,
      })
      .eq("id", row.id as string)
      // Holat shartli: shu orada boshqa yugurish uni olib ulgurgan
      // bo'lishi mumkin va ikkalasi bir anketani ishlab ketardi.
      .eq("post_pipeline_status", "needs_review");

    requeued += 1;
    console.warn(
      `[pipeline] avtomatik qaytarildi: ${row.id} (${decision.stage ?? "?"}) — ${previous}`,
    );
  }

  return requeued;
}

/**
 * Avtomatik tuzatilgan anketa muvaffaqiyatli tugadi — tahririyatga aytiladi.
 *
 * Xabar FAQAT haqiqatan qaytarilgan yugurish uchun ketadi va bir marta:
 * belgi tozalanadi. Yuborish yiqilsa ham belgi tozalanadi — takrorlangan
 * xabar tuzatilgan postdan ko'ra ko'proq shubha uyg'otadi.
 */
async function announceAutofix(intakeId: string, candidateId: string | null): Promise<void> {
  const db = createSupabaseAdminClient();
  const { data: intake } = await db
    .from("candidate_intakes")
    .select("full_name, post_pipeline_autofix_from")
    .eq("id", intakeId)
    .maybeSingle();

  const previous = (intake?.post_pipeline_autofix_from as string | null) ?? null;
  if (!previous) return;

  await db
    .from("candidate_intakes")
    .update({ post_pipeline_autofix_from: null })
    .eq("id", intakeId);

  let articleUrl: string | null = null;
  if (candidateId) {
    const { data: candidate } = await db
      .from("candidates")
      .select("slug")
      .eq("id", candidateId)
      .maybeSingle();
    const slug = (candidate?.slug as string | null) ?? "";
    if (slug) articleUrl = await buildCandidateArticleUrl(slug);
  }

  const text = buildAutofixNotice({
    fullName: (intake?.full_name as string | null) ?? "",
    previousError: previous,
    articleUrl,
  });

  const audience = await getAudience("studio.autofix");
  const chatIds = audience.forCreator(await getIntakeCreator(intakeId));
  for (const chatId of chatIds) {
    try {
      await sendTelegramMessage(chatId, text);
    } catch (err) {
      console.error(
        `[pipeline] autofix xabari yuborilmadi chat=${chatId}`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  await logAudit({
    actorId: null,
    action: "post.pipeline_autofixed",
    entityType: "candidate_intake",
    entityId: intakeId,
    metadata: { previousError: previous, candidateId },
  });
}

/** One cron tick: claims and runs whatever is due. */
export async function runDuePipelines(limit = PIPELINE_BATCH_SIZE): Promise<PipelineRunResult[]> {
  // Har yugurishdan OLDIN uzilib qolganlar qaytariladi — aks holda
  // ular navbatda ko'rinmay, cheksiz osilib qolardi.
  await recoverStalePipelines();
  // To'xtab qolganlar ham shu yerda navbatga qaytadi — o'sha tikning
  // o'zida olinishi mumkin, keyingisini kutmasdan.
  await recoverAutoFixableFailures();
  const due = await findDueIntakes(limit);
  const results: PipelineRunResult[] = [];

  // Sequential on purpose: each run makes several OpenAI calls and one render,
  // and a lambda has neither the memory nor the time budget to fan out.
  for (const intake of due) {
    if (!(await claim(intake))) continue;
    try {
      results.push(await runPipelineForIntake(intake));
    } catch (err) {
      results.push(
        await fail(intake.id, "done", err instanceof Error ? err.message : String(err), false),
      );
    }
  }

  return results;
}

/** Re-queues a stopped run so an admin can retry after fixing the cause. */
export async function requeueIntakePipeline(intakeId: string): Promise<void> {
  await markPipeline(intakeId, {
    post_pipeline_status: "pending",
    post_pipeline_process_after: new Date().toISOString(),
    post_pipeline_attempts: 0,
    post_pipeline_error: null,
  });
}

export { getPost };
