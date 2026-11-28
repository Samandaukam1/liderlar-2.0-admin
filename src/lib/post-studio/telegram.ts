import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { CANONICAL_PUBLIC_SITE_URL } from "@/lib/public-site";
import { resolvePublicWebUrl } from "./site-origin.ts";
import { buildTelegramCaption, captionExceedsLimit } from "./telegram-markdown.ts";
import {
  sendTelegramPhoto,
  TelegramSendError,
  type SentPhoto,
} from "./telegram-api.ts";
import { POST_DELIVERY_CHAT_IDS_KEY } from "./delivery-recipients.ts";
import { appendAdToCaption } from "./caption-ad.ts";
import { getBotPostPosition, loadPostAdTarget, resolvePostAd } from "./post-ad.ts";

/**
 * Private Telegram delivery bot — CHIQUVCHI tomon.
 *
 * The bot is never added to a channel and holds no channel id: people subscribe
 * themselves with /start, and each finished post is sent to every active
 * subscriber's own chat with sendPhoto. The token stays server-side — nothing
 * in this module is importable from a client component.
 *
 * Transport (fetch, error shapes, keyboards) lives in telegram-api.ts; the
 * inbound conversation — commands, keyboards, callbacks — lives in
 * bot-router.ts. This module owns subscribers and delivery.
 */

/**
 * Where "ariza qoldiring" in every caption points when nothing overrides it.
 * The application form lives on the public site at this fixed path; the origin
 * comes from the canonical constant, never from the poster's own request host,
 * which may be a preview deployment.
 */
export const DEFAULT_APPLICATION_URL = `${CANONICAL_PUBLIC_SITE_URL}/ariza_qoldirish`;

export const TELEGRAM_SETTINGS_KEYS = {
  applicationUrl: "telegram_bot.application_url",
  instagramUrl: "telegram_bot.instagram_url",
  username: "telegram_bot.username",
  postDeliveryChatIds: POST_DELIVERY_CHAT_IDS_KEY,
} as const;

export interface TelegramSettings {
  /** site_settings -> env -> canonical domain; never empty. */
  siteUrl: string;
  applicationUrl: string;
  instagramUrl: string;
  username: string;
}

/**
 * Caption links come from site_settings first and env second — never hardcoded,
 * and never from the request's own host, so a Vercel preview URL cannot leak
 * into a caption that thousands of subscribers receive.
 *
 * `siteUrl` resolves through lib/public-site.ts, the one place the public
 * domain is written down.
 */
export async function getTelegramSettings(): Promise<TelegramSettings> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("site_settings")
    .select("key, value")
    .in("key", Object.values(TELEGRAM_SETTINGS_KEYS));

  const settings = new Map((data ?? []).map((r) => [r.key as string, (r.value as string) ?? ""]));
  const pick = (key: string, envValue: string | undefined, fallback: string) =>
    (settings.get(key) || envValue || fallback).trim();

  const siteUrl = await resolvePublicWebUrl();
  const applicationUrl = pick(
    TELEGRAM_SETTINGS_KEYS.applicationUrl,
    process.env.NEXT_PUBLIC_APPLICATION_URL,
    DEFAULT_APPLICATION_URL,
  );

  return {
    siteUrl,
    applicationUrl: applicationUrl || DEFAULT_APPLICATION_URL,
    instagramUrl: pick(
      TELEGRAM_SETTINGS_KEYS.instagramUrl,
      process.env.NEXT_PUBLIC_INSTAGRAM_URL,
      "https://instagram.com/liderlar.uz",
    ),
    username: pick(TELEGRAM_SETTINGS_KEYS.username, process.env.TELEGRAM_BOT_USERNAME, "uzlye_rasmiy")
      .replace(/^@/, ""),
  };
}

/* ------------------------------------------------------------------ *
 * Delivery recipients
 * ------------------------------------------------------------------ */

/**
 * Records configured recipients without granting membership.
 *
 * Deliveries are recorded against `telegram_post_subscribers`, and that row is
 * what the "sent once" unique index keys on. A configured chat with no row
 * could therefore be sent the same post twice. For a private chat Telegram uses
 * the user's own id as the chat id, which is why one value seeds both columns.
 */
export async function ensureDeliverySubscribers(chatIds: number[]): Promise<void> {
  if (chatIds.length === 0) return;
  const db = createSupabaseAdminClient();
  const { data: existing } = await db
    .from("telegram_post_subscribers")
    .select("chat_id")
    .in("chat_id", chatIds);

  const known = new Set((existing ?? []).map((r) => Number(r.chat_id)));
  const missing = chatIds.filter((id) => !known.has(id));
  if (missing.length === 0) return;

  const { error } = await db.from("telegram_post_subscribers").upsert(
    missing.map((id) => ({
      telegram_user_id: id,
      chat_id: id,
      is_active: false,
      approval_status: "pending",
      first_name: "Tahririyat",
    })),
    { onConflict: "telegram_user_id", ignoreDuplicates: true },
  );
  if (error) {
    console.error("[telegram] delivery subscriber seed failed", error.message);
  }
}

/* ------------------------------------------------------------------ *
 * Subscribers
 * ------------------------------------------------------------------ */

export interface TelegramFrom {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  language_code?: string;
}

/** /start may request membership or resume an approved subscription. */
export async function upsertSubscriber(from: TelegramFrom, chatId: number): Promise<"pending" | "approved" | "rejected"> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("request_post_bot_membership", {
    p_user_id: from.id, p_chat_id: chatId, p_username: from.username ?? null,
    p_first_name: from.first_name ?? null, p_last_name: from.last_name ?? null,
    p_language_code: from.language_code ?? null,
  });
  if (error) throw new Error(`Obunachini saqlab bo‘lmadi: ${error.message}`);
  if (data !== "pending" && data !== "approved" && data !== "rejected") throw new Error("A’zolik holati noma’lum");
  return data;
}

export async function isSubscriberApproved(userId: number): Promise<boolean> {
  const { data, error } = await createSupabaseAdminClient().from("telegram_post_subscribers")
    .select("id").eq("telegram_user_id", userId).eq("approval_status", "approved").maybeSingle();
  if (error) throw new Error("Bot a’zoligini tekshirib bo‘lmadi");
  return Boolean(data);
}

export async function deactivateSubscriber(telegramUserId: number): Promise<void> {
  const db = createSupabaseAdminClient();
  await db
    .from("telegram_post_subscribers")
    .update({ is_active: false, stopped_at: new Date().toISOString() })
    .eq("telegram_user_id", telegramUserId);
}

async function deactivateSubscriberById(subscriberId: string): Promise<void> {
  const db = createSupabaseAdminClient();
  await db
    .from("telegram_post_subscribers")
    .update({ is_active: false, stopped_at: new Date().toISOString() })
    .eq("id", subscriberId);
}

export interface SubscriberStats {
  total: number;
  active: number;
  stopped: number;
  lastSentAt: string | null;
}

export async function getSubscriberStats(): Promise<SubscriberStats> {
  const db = createSupabaseAdminClient();
  const [{ count: total }, { count: active }, { data: last }] = await Promise.all([
    db.from("telegram_post_subscribers").select("id", { count: "exact", head: true }),
    db
      .from("telegram_post_subscribers")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true).eq("approval_status", "approved"),
    db
      .from("telegram_post_subscribers")
      .select("last_sent_at")
      .not("last_sent_at", "is", null)
      .order("last_sent_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    total: total ?? 0,
    active: active ?? 0,
    stopped: (total ?? 0) - (active ?? 0),
    lastSentAt: (last?.last_sent_at as string | null) ?? null,
  };
}

/* ------------------------------------------------------------------ *
 * Delivery
 * ------------------------------------------------------------------ */

export interface DeliveryResult {
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
  errors: { subscriberId: string; error: string }[];
}

export interface DeliverOptions {
  /** Re-send only to subscribers whose last attempt for this post failed. */
  onlyFailed?: boolean;
  actorId?: string | null;
  /**
   * Restrict the fan-out to these chats. Automated runs pass the configured
   * editorial recipients so a batch cannot post to the whole subscriber list;
   * omitting it keeps the manual "send to everyone" behaviour.
   */
  chatIds?: number[];
  /**
   * Deliberately send this post again to chats that already have it.
   *
   * This is the one path that bypasses the "sent once" guarantee, so it is
   * never reached by a retry, a cron tick or a batch — only by an admin who
   * confirmed it. The prior `sent` rows are cleared first: the partial unique
   * index would otherwise reject the second insert, and leaving them would make
   * the delivery history claim two simultaneous sends.
   */
  force?: boolean;
}

/**
 * Sends one rendered post to every active subscriber.
 *
 * A failure for one chat never stops the run; permanent failures (blocked bot,
 * chat gone) deactivate that subscriber. Anyone who already has a `sent` row
 * for this post is skipped, so a re-run cannot double-post.
 */
/**
 * Telegram allows a bot roughly 30 messages a second overall. Pacing just under
 * that keeps a large batch out of the flood limiter entirely, which is far
 * cheaper than being throttled and retrying.
 */
const SEND_INTERVAL_MS = 40;
/** Attempts per subscriber for errors Telegram says are temporary. */
const MAX_SEND_ATTEMPTS = 3;
/** Never sleep longer than this on a `retry_after`, to stay inside the run. */
const MAX_RETRY_WAIT_MS = 10_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One subscriber, with the flood limit honoured.
 *
 * A 429 carries Telegram's own `retry_after`; waiting exactly that long and
 * trying again is the documented way through it. Anything permanent, or a
 * transient error that survives every attempt, is thrown to the caller.
 */
async function sendWithRetry(
  chatId: number,
  photo: Buffer | string,
  caption: string,
): Promise<SentPhoto> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await sendTelegramPhoto(chatId, photo, caption);
    } catch (err) {
      const error = err instanceof TelegramSendError ? err : null;
      if (!error?.isTransient || attempt >= MAX_SEND_ATTEMPTS) throw err;
      const wait = Math.min((error.retryAfter ?? attempt) * 1000, MAX_RETRY_WAIT_MS);
      await sleep(wait);
    }
  }
}

export async function deliverPostToSubscribers(
  postId: string,
  photo: Buffer,
  caption: string,
  options: DeliverOptions = {},
): Promise<DeliveryResult> {
  const db = createSupabaseAdminClient();

  if (captionExceedsLimit(caption)) {
    throw new Error(
      `Telegram caption ${[...caption].length} belgidan iborat — 1024 chegarasidan oshdi.`,
    );
  }

  /*
   * REKLAMA SHU YERDA QO'SHILADI — saqlangan caption REKLAMASIZ qoladi.
   *
   * Bu funksiya barcha yuborish yo'llarining yagona tor joyi (pipeline,
   * jadval, qo'lda, majburiy). Reklama postga birinchi yuborishda
   * yopishtiriladi, keyingi yuborishlar o'shani saqlaydi. Sig'masa yoki
   * reklama tizimida xato bo'lsa post reklamasiz ketadi — hech qachon
   * to'xtamaydi.
   */
  let adMeta: Record<string, unknown> = { adId: null, adApplied: false };
  try {
    const target = await loadPostAdTarget(postId);
    if (target) {
      const [ad, position] = await Promise.all([resolvePostAd(target), getBotPostPosition()]);
      const composed = appendAdToCaption(caption, ad, position);
      caption = composed.caption;
      adMeta = { adId: ad?.id ?? null, adApplied: composed.applied, adReason: composed.reason ?? null };
    }
  } catch (err) {
    console.error("[telegram] reklama qo'shilmadi, post reklamasiz ketadi:", err instanceof Error ? err.message : err);
  }

  // Configured recipients still require membership approval. Seeding a pending
  // row lets admins review them without bypassing the approval gate.
  if (options.chatIds?.length) await ensureDeliverySubscribers(options.chatIds);

  let subscriberQuery = db
    .from("telegram_post_subscribers")
    .select("id, chat_id, telegram_user_id")
    .eq("is_active", true).eq("approval_status", "approved");
  if (options.chatIds?.length) {
    subscriberQuery = subscriberQuery.in("chat_id", options.chatIds);
  }

  const [{ data: subscribers }, { data: deliveries }] = await Promise.all([
    subscriberQuery,
    db.from("telegram_post_deliveries").select("subscriber_id, status").eq("post_id", postId),
  ]);

  // A forced resend treats nobody as already served. The old `sent` rows are
  // dropped so the partial unique index accepts the new ones; the audit entry
  // below is what records that this happened.
  const alreadySent = options.force
    ? new Set<string>()
    : new Set(
        (deliveries ?? []).filter((d) => d.status === "sent").map((d) => d.subscriber_id as string),
      );

  if (options.force) {
    const recipients = (subscribers ?? []).map((s) => s.id as string);
    if (recipients.length > 0) {
      await db
        .from("telegram_post_deliveries")
        .delete()
        .eq("post_id", postId)
        .in("subscriber_id", recipients);
    }
  }
  const previouslyFailed = new Set(
    (deliveries ?? []).filter((d) => d.status === "failed").map((d) => d.subscriber_id as string),
  );

  const result: DeliveryResult = { attempted: 0, sent: 0, failed: 0, skipped: 0, errors: [] };
  const rows: Record<string, unknown>[] = [];
  const sentSubscriberIds: string[] = [];

  // Set by the first successful send; every later one references the image
  // Telegram already holds instead of re-uploading it.
  let uploaded: string | null = null;
  let previousSendAt = 0;

  for (const subscriber of subscribers ?? []) {
    const id = subscriber.id as string;

    if (alreadySent.has(id)) {
      result.skipped += 1;
      continue;
    }
    if (options.onlyFailed && !previouslyFailed.has(id)) {
      result.skipped += 1;
      continue;
    }

    // Pace against the bot-wide rate limit, measured from the last send rather
    // than slept unconditionally, so a slow upload does not add to the gap.
    const sinceLast = Date.now() - previousSendAt;
    if (previousSendAt > 0 && sinceLast < SEND_INTERVAL_MS) {
      await sleep(SEND_INTERVAL_MS - sinceLast);
    }

    // Approval may have been revoked while earlier recipients were being sent.
    const { data: currentMember, error: membershipError } = await db.from("telegram_post_subscribers")
      .select("id").eq("id", id).eq("is_active", true).eq("approval_status", "approved").maybeSingle();
    if (membershipError) throw new Error("Post oluvchining ruxsatini tekshirib bo‘lmadi");
    if (!currentMember) continue;
    result.attempted += 1;
    try {
      const sent = await sendWithRetry(subscriber.chat_id as number, uploaded ?? photo, caption);
      previousSendAt = Date.now();
      uploaded = uploaded ?? sent.fileId;
      result.sent += 1;
      sentSubscriberIds.push(id);
      rows.push({
        post_id: postId,
        subscriber_id: id,
        telegram_message_id: sent.messageId,
        status: "sent",
      });
    } catch (err) {
      previousSendAt = Date.now();
      const error = err instanceof TelegramSendError ? err : null;
      const message = err instanceof Error ? err.message : String(err);
      result.failed += 1;
      result.errors.push({ subscriberId: id, error: message });
      rows.push({ post_id: postId, subscriber_id: id, status: "failed", error: message });

      if (error?.isPermanent) await deactivateSubscriberById(id);
    }
  }

  if (rows.length > 0) {
    // A failed row for a subscriber that later succeeded must not violate the
    // "sent once" unique index, which is why that index is partial on 'sent'.
    await db.from("telegram_post_deliveries").insert(rows);
  }
  if (sentSubscriberIds.length > 0) {
    await db
      .from("telegram_post_subscribers")
      .update({ last_sent_at: new Date().toISOString() })
      .in("id", sentSubscriberIds);
  }

  await logAudit({
    actorId: options.actorId ?? null,
    action: options.force ? "post.telegram_force_resent" : "post.telegram_delivered",
    entityType: "candidate_social_posts",
    entityId: postId,
    // A forced resend is always worth a second look in the log: it is the only
    // way a subscriber receives the same post twice.
    severity: options.force || result.failed > 0 ? "warning" : "info",
    metadata: {
      ...result,
      onlyFailed: Boolean(options.onlyFailed),
      forced: Boolean(options.force),
      ...adMeta,
    },
  });

  return result;
}

/** Per-post delivery tallies for the studio panel. */
export async function getPostDeliveryStats(postId: string): Promise<{
  sent: number;
  failed: number;
  lastSentAt: string | null;
}> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("telegram_post_deliveries")
    .select("status, sent_at")
    .eq("post_id", postId)
    .order("sent_at", { ascending: false });

  const rows = data ?? [];
  // A subscriber that failed and was later retried successfully counts once.
  return {
    sent: rows.filter((r) => r.status === "sent").length,
    failed: rows.filter((r) => r.status === "failed").length,
    lastSentAt: (rows[0]?.sent_at as string | undefined) ?? null,
  };
}

export { buildTelegramCaption };
export { parseTelegramCommand } from "./telegram-command.ts";

// Transport moved to telegram-api.ts; re-exported so every existing importer
// (routes, scheduler, server actions) keeps its single entry point.
export {
  answerCallbackQuery,
  botToken,
  editTelegramMessageText,
  isTelegramConfigured,
  sendTelegramMessage,
  sendTelegramPhoto,
  TelegramSendError,
} from "./telegram-api.ts";
export type { SentPhoto } from "./telegram-api.ts";
