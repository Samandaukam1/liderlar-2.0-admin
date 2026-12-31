import type { NextRequest } from "next/server";
import { extractRawToken, hashIntakeToken } from "@/lib/intake/tokens";
import { resolveActiveLink, getIntakeSettings } from "@/lib/intake/data";
import { validateContact } from "@/lib/intake/schemas";
import { enforceRateLimit } from "@/lib/intake/rate-limit";
import { clientIpHash, jsonError, noStoreJson, originAllowed, readJsonBody } from "@/lib/intake/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canAdvanceAnswer, type AnswerState } from "@/lib/intake/constants";
import { askPaymentOnSubmit } from "@/lib/intake/payment";
import { onIntakeSubmitted } from "@/lib/sales/flow/engine";
import { getIntakeTenant, onOrgIntakeSubmitted, saveOrgGuardian } from "@/lib/encyclopedia/intake-bridge";
import { ORG_CONSENT_VERSION, parseGuardian } from "@/lib/encyclopedia/consent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/intake/submit — save final contact/consent then run the validation RPC. */
export async function POST(request: NextRequest) {
  if (!originAllowed(request.headers)) return jsonError(403, "Ruxsat etilmagan manba");

  const body = await readJsonBody(request);
  const rawToken = extractRawToken(request.headers, body.token);
  if (!rawToken) return jsonError(400, "Havola topilmadi");

  const rl = enforceRateLimit("submit", hashIntakeToken(rawToken));
  if (!rl.ok) return jsonError(429, "Juda ko‘p urinish", { retryAfterSeconds: rl.retryAfterSeconds });

  const contact = validateContact({
    phone: String(body.phone ?? ""),
    telegram: String(body.telegram ?? ""),
    instagram: String(body.instagram ?? ""),
    consent: body.consent === true,
  });
  if (!contact.ok) return noStoreJson({ ok: false, errors: contact.errors }, 422);

  const resolved = await resolveActiveLink(rawToken);
  if (!resolved) return jsonError(404, "Havola yaroqsiz yoki muddati tugagan");

  // Tashkilot anketasi: tenant havolaga bog'langan yozuvdan olinadi, so'rovdan emas.
  const tenant = await getIntakeTenant(resolved.intakeId);
  const guardian = tenant ? parseGuardian(body) : null;
  if (guardian && !guardian.ok) return noStoreJson({ ok: false, errors: guardian.errors }, 422);

  const admin = createSupabaseAdminClient();
  const settings = await getIntakeSettings();

  const { data: intake } = await admin
    .from("candidate_intakes")
    .select("template_id")
    .eq("id", resolved.intakeId)
    .maybeSingle();
  if (!intake) return jsonError(404, "Anketa topilmadi");

  const [
    { data: questions, error: questionsError },
    { data: answers, error: answersError },
  ] = await Promise.all([
    admin
      .from("candidate_intake_questions")
      .select("id, is_required, allow_no_answer")
      .eq("template_id", intake.template_id),
    admin
      .from("candidate_intake_answers")
      .select("question_id, answer_state, plain_text")
      .eq("intake_id", resolved.intakeId),
  ]);
  if (questionsError || answersError) {
    return jsonError(500, "Anketa validatsiyasini bajarib bo‘lmadi");
  }
  if (!questions?.length) return jsonError(500, "Anketa savollari topilmadi");

  const answerByQuestion = new Map(
    (answers ?? []).map((answer) => [answer.question_id as string, answer]),
  );
  // Every question that offers a "Yo‘q" escape may be left untouched — only a
  // question that is required *and* refuses "Yo‘q" can block the submission.
  const missingAnswers = (questions ?? []).filter((question) => {
    if (!question.is_required || question.allow_no_answer) return false;
    const answer = answerByQuestion.get(question.id as string);
    return (
      !answer ||
      !canAdvanceAnswer(
        answer.answer_state as AnswerState,
        (answer.plain_text as string) ?? "",
      )
    );
  }).length;
  if (missingAnswers > 0) {
    return noStoreJson(
      {
        ok: false,
        errors: [`${missingAnswers} ta majburiy savol javobsiz qolgan`],
      },
      422,
    );
  }

  // Server never trusts client state: the photo confirmation is validated by the
  // authoritative RPC (checks selected_photo_source + processed attachment).
  const { data: isPhotoConfirmed, error: photoConfirmError } = await admin.rpc(
    "candidate_intake_photo_is_confirmed",
    { p_intake_id: resolved.intakeId },
  );
  if (photoConfirmError || isPhotoConfirmed !== true) {
    return noStoreJson(
      { ok: false, errors: ["Original yoki AI rasmni tasdiqlash shart"] },
      422,
    );
  }

  const { error: contactSaveError } = await admin
    .from("candidate_intakes")
    .update({
      phone_e164: contact.phone,
      telegram_username: contact.telegram,
      instagram_username: contact.instagram,
      consent_given: true,
      consent_text_version: tenant ? ORG_CONSENT_VERSION : settings.consentVersion,
      consent_at: new Date().toISOString(),
      consent_ip_hash: clientIpHash(request.headers),
    })
    .eq("id", resolved.intakeId);
  if (contactSaveError) return jsonError(500, "Yakuniy ma’lumotlarni saqlab bo‘lmadi");

  if (tenant && guardian?.ok) await saveOrgGuardian(tenant, resolved.intakeId, guardian.value);

  const { data: result, error } = await admin.rpc("submit_candidate_intake", {
    p_intake: resolved.intakeId,
    p_actor: null,
  });
  if (error) return jsonError(500, "Yuborishda xatolik yuz berdi");

  const res = result as { ok: boolean; errors?: string[] };
  if (!res?.ok) return noStoreJson({ ok: false, errors: res?.errors ?? ["Yuborib bo‘lmadi"] }, 422);

  // A successful (re-)submission resolves any candidate-visible AI feedback.
  await admin
    .from("candidate_intake_ai_feedback")
    .update({ is_resolved: true })
    .eq("intake_id", resolved.intakeId)
    .eq("is_resolved", false);

  /*
   * TASHKILOT ANKETASI SHU YERDA TUGAYDI: to'lov savoli va sotuv oqimi faqat
   * Liderlar.uz uchun. Ariza holatini baza triggeri anketa bilan birga
   * o'zgartirdi; bu yerda faqat jurnal va tashkilot adminlariga xabar.
   */
  if (tenant) {
    await onOrgIntakeSubmitted(tenant, resolved.intakeId).catch((err: unknown) => {
      console.error("[intake-submit] tashkilot xabari:", err instanceof Error ? err.message : String(err));
    });
    return noStoreJson({ ok: true });
  }

  // The editorial team is asked about payment straight away rather than at the
  // next two-hourly sweep. It is deliberately awaited — a fire-and-forget
  // promise is not guaranteed to survive the response on a serverless runtime —
  // and it swallows its own failures, so a Telegram outage cannot turn a
  // successful submission into an error for the candidate.
  await askPaymentOnSubmit(resolved.intakeId);

  // AI Sotuv botidan kelgan anketa bo'lsa, sotuv oqimiga signal beriladi:
  // mijozga tasdiq va to'lov ma'lumotlari yuboriladi. Bog'liq suhbat
  // bo'lmasa funksiya jimgina null qaytaradi, ya'ni oddiy anketa
  // topshirish yo'liga hech narsa qo'shmaydi. Xatosini o'zi yutadi —
  // sotuv boti ishlamayotgani muvaffaqiyatli topshirishni buzmasligi kerak.
  try {
    await onIntakeSubmitted(resolved.intakeId);
  } catch (err) {
    console.error(
      "[intake-submit] sotuv oqimi signali:",
      err instanceof Error ? err.message : String(err),
    );
  }

  return noStoreJson({ ok: true });
}
