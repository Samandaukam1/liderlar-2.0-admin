import "server-only";
import {
  answerCallbackQuery,
  editTelegramMessageCaption,
  editTelegramMessageText,
  sendTelegramMessage,
  type InlineButton,
} from "./telegram-api.ts";
import {
  parseVoteCallback,
  REGION_POLL_BUTTON_LABEL,
  REGION_POLL_COMMAND,
} from "./region-vote.ts";
import {
  getChannelId,
  publishRegionVote,
  recordRegionVote,
  saveChannelId,
} from "./region-vote-service.ts";
import {
  buildChannelConfirmedCaption,
  confirmChannelPost,
  parseChannelConfirmCallback,
} from "./channel-reminder.ts";
import { getChatAccess, getChatIdsWithPermission } from "@/lib/bot-access/service";
import {
  isLegacyBioLink,
  parseCandidateReference,
  parseVipCallback,
  VIP_BUTTON_LABEL,
  VIP_COMMAND,
  VIP_LEGACY_LINK_REPLY,
} from "@/lib/vip/bot-messages";
import { handleVipCallback, handleVipInlineQuery, sendVipCard, sendVipPrompt } from "@/lib/vip/bot-flow";
import type { BotPermission } from "@/lib/bot-access/catalog";
import {
  deactivateSubscriber,
  upsertSubscriber,
  isSubscriberApproved,
  type TelegramFrom,
} from "./telegram.ts";
import { parseTelegramCommand } from "./telegram-command.ts";
import { parseOrgCallback } from "@/lib/encyclopedia/bot-messages";
import { handleOrgCallback, handleOrgMessage } from "@/lib/encyclopedia/bot-flow";
import {
  BATCH_BUTTON_LABEL,
  buildBotStatusReport,
  buildPaymentUndoPayload,
  handleBlacklistCallback,
  handlePaymentCallback,
  parseBlacklistCallback,
  parsePaymentCallback,
  parsePaymentUndoCallback,
  REPORT_BUTTON_LABEL,
  UNDO_BUTTON_LABEL,
  undoPaymentConfirmation,
} from "@/lib/intake/payment.ts";
import { runBotBatchButton } from "@/lib/intake/publish-batch.ts";
import {
  BLACKLIST_ADD_BUTTON_LABEL,
  BLACKLIST_NAME_PROMPT,
  blacklistRemoveCallbackData,
  buildBlacklistReasonPrompt,
  buildBlacklistResultMessage,
  isBlacklistPromptReply,
  isBlacklistReasonReply,
  normalizeBlacklistReason,
  parseBlacklistRemoveCallback,
  parseBlacklistReasonPrompt,
} from "@/lib/intake/blacklist-match.ts";
import {
  addToBlacklist,
  findSimilarInBlacklist,
  removeFromBlacklistBySlug,
  BLACKLIST_REASON_CONTRACT,
} from "@/lib/intake/blacklist.ts";
import { createIntakeLinkFromBot, handleIntakeNameStep } from "@/lib/intake/intake-link-bot";
import {
  INTAKE_LINK_BUTTON_LABEL,
  INTAKE_LINK_COMMAND,
  INTAKE_LINK_NAME_PROMPT,
  isIntakeLinkNamePrompt,
  parseIntakeGenderCallback,
  parseNameFromGenderPrompt,
} from "@/lib/intake/intake-link-messages";
import {
  buildCrmListPage,
  CRM_LIST_BY_BUTTON,
  CRM_LIST_BY_COMMAND,
  FILLING_BUTTON_LABEL,
  parseCrmListCallback,
  PUBLISHED_BUTTON_LABEL,
  WAITING_BUTTON_LABEL,
  type CrmListKind,
} from "@/lib/intake/crm-lists.ts";

/**
 * Botning KIRUVCHI qatlami — suhbat, tugmalar, callbacklar.
 *
 * telegram.ts chiquvchi tomon bilan shug'ullanadi (obunachilar, post
 * yetkazish). Dispatch shu yerda alohida turadi, chunki u batch va to'lov
 * modullariga murojaat qiladi, ular esa o'z navbatida pipeline orqali
 * telegram.ts ga qaytadi — bir modulda bo'lsa aylanma import chiqardi.
 */

export const START_REPLY = [
  "Assalomu alaykum! 👋",
  "",
  "Siz O‘zbekiston Lider Yoshlari post yetkazib beruvchi botiga muvaffaqiyatli ulandingiz.",
  "",
  "Endi LIDERLAR.UZ ensiklopediyasida yangi lider maqolasi va posti e’lon qilinganda, tayyor postlarni shu yerda qabul qilishingiz mumkin.",
  "",
  "Obunani to‘xtatish: /stop",
].join("\n");

export const STOP_REPLY =
  "Post xabarnomalari to‘xtatildi. Qayta ulanish uchun /start yuboring.";

/** Anything that is not a known command still gets an answer. */
export const HELP_REPLY = [
  "Botdan foydalanish uchun:",
  "/start — postlarni olish",
  "/stop — postlarni to‘xtatish",
].join("\n");

/**
 * The same help plus the editorial actions.
 *
 * An ordinary subscriber must not even learn that the CRM lists exist, so the
 * two texts are separate rather than one text with a conditional tail.
 */
export const EDITORIAL_HELP_REPLY = [
  HELP_REPLY,
  "",
  "Tahririyat uchun:",
  "/hisobot — hozirgi hisobot",
  "/chop — chop etishga tayyorlarni ishga tushirish",
  "/chopetilganlar — chop etilganlar ro‘yxati",
  "/kutayotganlar — kutayotganlar ro‘yxati",
  "/toldirayotganlar — to‘ldirayotganlar ro‘yxati",
  "/qora — qora ro‘yxatga ism kiritish",
  "/anketa — nomzodga anketa havolasi yaratish",
  "/sorovnoma — kanal uchun hudud so‘rovnomasi",
  "/vip — nomzodga faollashtirish havolasi va VIP berish",
].join("\n");

export const NOT_AUTHORIZED_REPLY =
  "Bu amal faqat tahririyat uchun. Siz postlarni qabul qilishda davom etasiz.";

export interface TelegramUpdate {
  /**
   * Harf-harf qidiruv (inline rejim): muharrir "@bot ism" yozgan sari
   * keladi. Chat yo'q — ruxsat yozayotgan ODAMNING id si bo'yicha.
   */
  inline_query?: {
    id: string;
    from?: TelegramFrom;
    query?: string;
  };
  message?: {
    chat?: { id?: number };
    from?: TelegramFrom;
    text?: string;
    /**
     * Qaysi xabarga javob berilgani. Qora ro'yxat oqimi shu maydonga
     * tayanadi: bot savolni `force_reply` bilan yuboradi va javobni
     * aynan shu orqali taniydi — chat holati hech qayerda saqlanmaydi.
     */
    reply_to_message?: { text?: string };
    /**
     * Kanaldan uzatilgan post. Kanal identifikatorini shu yerdan
     * olamiz: uni Telegram interfeysi ko'rsatmaydi va moderator
     * qo'lda topa olmaydi.
     */
    forward_from_chat?: { id?: number; type?: string; title?: string };
  };
  callback_query?: {
    id: string;
    from?: TelegramFrom;
    data?: string;
    /**
     * `text` kerak: anketa oqimida ism BOT XABARINING MATNIDA
     * saqlanadi va callback kelganda o'sha yerdan o'qiladi. Chat
     * holati bazada saqlanmaydi.
     */
    message?: { chat?: { id?: number }; message_id?: number; text?: string };
  };
}

/**
 * Who may run editorial actions — PER FUNCTION.
 *
 * Ruxsatlar panelning "Botlar boshqaruvi" bo'limida (`bot_access`) har
 * funksiya uchun alohida beriladi: odamga to'lov tasdig'ini berib, qora
 * ro'yxatni bermaslik mumkin.
 *
 * The keyboard is only half the guard — a chat id can be spoofed by nobody, but
 * a button label can be typed by anyone, so every privileged branch re-checks
 * the specific permission rather than trusting that the keyboard was never
 * shown. A database error denies.
 */
async function isEditorialChat(chatId: number, permission: BotPermission): Promise<boolean> {
  const configured = await getChatIdsWithPermission(permission).catch((err: unknown) => {
    console.error("[telegram-webhook] bot_access o‘qilmadi — rad etildi", err instanceof Error ? err.message : err);
    return [] as number[];
  });
  return configured.includes(chatId);
}

/** Editors get only the buttons they may use; ordinary subscribers just receive posts. */
function keyboardFor(access: ReadonlySet<BotPermission>): string[][] | undefined {
  const rows: string[][] = [];
  if (access.has("studio.report")) rows.push([REPORT_BUTTON_LABEL]);
  if (access.has("studio.batch")) rows.push([BATCH_BUTTON_LABEL]);
  if (access.has("studio.payments")) rows.push([UNDO_BUTTON_LABEL]);
  // The three CRM lists read candidate data, so they are shown — and, below,
  // re-checked — only for chats holding the CRM permission.
  if (access.has("studio.crm")) rows.push([PUBLISHED_BUTTON_LABEL], [WAITING_BUTTON_LABEL, FILLING_BUTTON_LABEL]);
  if (access.has("studio.blacklist")) rows.push([BLACKLIST_ADD_BUTTON_LABEL]);
  if (access.has("studio.intake_link")) rows.push([INTAKE_LINK_BUTTON_LABEL]);
  if (access.has("studio.region_poll")) rows.push([REGION_POLL_BUTTON_LABEL]);
  if (access.has("studio.vip")) rows.push([VIP_BUTTON_LABEL]);
  return rows.length > 0 ? rows : undefined;
}

/**
 * Ro'yxatning birinchi sahifasi — BUGUN kesimida.
 *
 * Standart "bugun": ilgari har bosishda butun ro'yxat kelardi va
 * muharrir bugungi bir nechta yozuvni topish uchun sahifalarni
 * varaqlashi kerak bo'lardi. Boshqa kesimlar xabar ostidagi tugmalar
 * bilan ochiladi.
 */
async function sendCrmList(chatId: number, kind: CrmListKind, owner: number | null): Promise<void> {
  const page = await buildCrmListPage(kind, 1, "today", owner);
  await sendTelegramMessage(chatId, page.text, {
    inlineKeyboard: page.keyboard.length > 0 ? page.keyboard : undefined,
  });
  console.log(`[telegram-webhook] sendMessage success command=crm:${kind} total=${page.total}`);
}

/**
 * Handles one webhook update.
 *
 * The subscriber write is deliberately non-fatal. It used to run as
 * `await upsertSubscriber(...)` directly in front of the reply, so any database
 * problem — a missing migration, an RLS change, a transient PostgREST error —
 * threw before sendMessage was ever reached and the user got total silence
 * while Telegram still saw a 200. The reply now goes out regardless, and the
 * database failure is logged loudly instead of swallowing the conversation.
 */
export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  // A tapped inline button arrives as a callback_query, not a message. This is
  // how the payment question is answered, so it is checked first.
  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
    return;
  }

  if (update.inline_query) {
    const userId = update.inline_query.from?.id;
    const inlineAccess = userId ? await getChatAccess(userId) : { permissions: new Set<BotPermission>(), ownOnly: false };
    await handleVipInlineQuery(update.inline_query, {
      allowed: inlineAccess.permissions.has("studio.vip") && Boolean(userId && await isSubscriberApproved(userId)),
      ownerChatId: inlineAccess.ownOnly && userId ? userId : null,
    });
    return;
  }

  const message = update.message;
  const chatId = message?.chat?.id;
  const from = message?.from;

  if (!chatId || !from?.id) {
    console.log("[telegram-webhook] update ignored: no chat or sender");
    return;
  }

  const command = parseTelegramCommand(message?.text);
  const text = (message?.text ?? "").trim();
  /*
   * TASHKILOT ADMINI — obuna va tahririyat ruxsatidan OLDIN: u post
   * botining a'zosi emas, huquqi `encyclopedia_admins` dan olinadi.
   */
  if (await handleOrgMessage({ chatId, from: { id: from.id, username: from.username }, text, command, replyText: message?.reply_to_message?.text })) return;
  const { permissions: access, ownOnly } = await getChatAccess(chatId);
  // "Faqat o'z nomzodlari" rejimida ro'yxatlar shu chat yaratgan anketalar bilan cheklanadi.
  const owner = ownOnly ? chatId : null;
  const can = (permission: BotPermission) => access.has(permission);
  // Tahririyat yordami — kamida bitta Post Studio funksiyasi bo'lsa.
  const editorial = [...access].some((permission) => permission.startsWith("studio."));
  const keyboard = keyboardFor(access);
  console.log(`[telegram-webhook] command=${command || "(none)"} editorial=${editorial}`);

  if (command === "/start") {
    let membership: "pending" | "approved" | "rejected";
    try {
      membership = await upsertSubscriber(from, chatId);
    } catch (error) {
      console.error("[telegram-webhook] membership request failed", error);
      await sendTelegramMessage(chatId, "So‘rovni yuborib bo‘lmadi. Birozdan keyin /start bilan qayta urinib ko‘ring.");
      return;
    }
    if (membership === "rejected") return;
    if (membership === "pending") {
      await sendTelegramMessage(chatId, "So‘rovingiz yuborildi. Admin tasdiqlagandan keyin botga a’zo bo‘lasiz va postlarni qabul qilasiz.");
      return;
    }
    await sendTelegramMessage(chatId, START_REPLY, { replyKeyboard: keyboard });
    return;
  }

  if (command === "/stop") {
    try {
      await deactivateSubscriber(from.id);
      console.log("[telegram-webhook] subscriber deactivated");
    } catch (err) {
      console.error(
        "[telegram-webhook] subscriber deactivate failed:",
        err instanceof Error ? err.message : String(err),
      );
    }
    await sendTelegramMessage(chatId, STOP_REPLY);
    console.log("[telegram-webhook] sendMessage success command=/stop");
    return;
  }

  if (!await isSubscriberApproved(from.id)) return;

  // Each editorial action is reachable both as its keyboard button and as a
  // typed command, because a button press arrives as an ordinary message
  // carrying its label — there is no way to tell the two apart.
  if (command === "/hisobot" || text === REPORT_BUTTON_LABEL) {
    if (!can("studio.report")) return deny(chatId, keyboard);
    await sendTelegramMessage(chatId, await buildBotStatusReport(), { replyKeyboard: keyboard });
    console.log("[telegram-webhook] sendMessage success command=report");
    return;
  }

  if (command === "/chop" || text === BATCH_BUTTON_LABEL) {
    if (!can("studio.batch")) return deny(chatId, keyboard);
    // Same queue the panel drives: this starts it if idle, and reports on it
    // if it is already running.
    await sendTelegramMessage(chatId, await runBotBatchButton(), { replyKeyboard: keyboard });
    console.log("[telegram-webhook] sendMessage success command=batch");
    return;
  }

  if (command === "/bekor" || text === UNDO_BUTTON_LABEL) {
    if (!can("studio.payments")) return deny(chatId, keyboard);
    const payload = await buildPaymentUndoPayload(owner);
    await sendTelegramMessage(chatId, payload.text, {
      inlineKeyboard: payload.keyboard.length > 0 ? payload.keyboard : undefined,
    });
    console.log("[telegram-webhook] sendMessage success command=undo");
    return;
  }

  if (command === VIP_COMMAND || text === VIP_BUTTON_LABEL) {
    if (!can("studio.vip")) return deny(chatId, keyboard);
    await sendVipPrompt(chatId);
    console.log("[telegram-webhook] sendMessage success command=vip-prompt");
    return;
  }

  /*
   * KANALNI RO'YXATGA OLISH.
   *
   * Moderator kanaldan post uzatganda uning identifikatori
   * saqlanadi. Boshqa yo'l yo'q: Telegram kanal id'sini (manfiy 13
   * xonali son) interfeysda ko'rsatmaydi va odam uni qo'lda topa
   * olmaydi.
   */
  const forwarded = message?.forward_from_chat;
  if (forwarded?.type === "channel" && typeof forwarded.id === "number") {
    if (!can("studio.channel")) return deny(chatId, keyboard);
    await saveChannelId(forwarded.id, forwarded.title ?? null);
    await sendTelegramMessage(
      chatId,
      `✅ Kanal saqlandi: ${forwarded.title ?? "(nomsiz)"}\n\n` +
        "Endi “Hudud so‘rovnomasi” tugmasini bosing.",
      { replyKeyboard: keyboard },
    );
    return;
  }

  /*
   * HUDUD SO'ROVNOMASI.
   *
   * Bot so'rovnomani MODERATORNING chatiga yuboradi, kanalga emas:
   * kanal identifikatori hech qayerda saqlanmagan va bot u yerda
   * admin ekani ham kafolatlanmagan. Moderator uni bir bosishda
   * kanalga uzatadi — bu ishonchliroq va hech qanday sozlama
   * talab qilmaydi.
   */
  if (command === REGION_POLL_COMMAND || text === REGION_POLL_BUTTON_LABEL) {
    if (!can("studio.region_poll")) return deny(chatId, keyboard);
    await sendRegionPoll(chatId);
    return;
  }

  /*
   * ANKETA HAVOLASI — IKKI QADAM, HOLATSIZ.
   *
   * Qora ro'yxat oqimi bilan bir xil naqsh: savol `force_reply`
   * bilan ketadi, javob `reply_to_message` orqali taniladi. Chat
   * holati bazada saqlanmaydi — saqlansa, yarim tashlab ketilgan
   * suhbat keyingi har qanday xabarni ism deb o'qib yuborardi.
   */
  if (command === INTAKE_LINK_COMMAND || text === INTAKE_LINK_BUTTON_LABEL) {
    if (!can("studio.intake_link")) return deny(chatId, keyboard);
    await sendTelegramMessage(chatId, INTAKE_LINK_NAME_PROMPT, { forceReply: true });
    console.log("[telegram-webhook] sendMessage success command=intake-link-prompt");
    return;
  }

  if (isIntakeLinkNamePrompt(message?.reply_to_message?.text)) {
    // Javob ham qayta tekshiriladi: savol boshqa chatga uzatilishi
    // va u yerdan javob berilishi mumkin.
    if (!can("studio.intake_link")) return deny(chatId, keyboard);
    const step = handleIntakeNameStep(text);
    await sendTelegramMessage(chatId, step.text, {
      ...(step.keyboard ? { inlineKeyboard: step.keyboard } : {}),
      ...(step.askAgain ? { forceReply: true } : {}),
    });
    console.log(`[telegram-webhook] anketa ism qadami: ok=${step.ok}`);
    return;
  }

  /*
   * Qora ro'yxat — IKKI QADAM, lekin holatsiz.
   *
   * Tugma bosilganda savol `force_reply` bilan yuboriladi. Moderator
   * javob yozganda Telegram uni `reply_to_message` bilan qaytaradi va
   * bot shundan "bu qora ro'yxat uchun ism" ekanini biladi. Chat holati
   * bazada saqlanmaydi: saqlansa, yarim tashlab ketilgan suhbat keyingi
   * har qanday xabarni ism deb o'qib yuborardi.
   */
  if (command === "/qora" || text === BLACKLIST_ADD_BUTTON_LABEL) {
    if (!can("studio.blacklist")) return deny(chatId, keyboard);
    await sendTelegramMessage(chatId, BLACKLIST_NAME_PROMPT, { forceReply: true });
    console.log("[telegram-webhook] sendMessage success command=blacklist-prompt");
    return;
  }

  if (isBlacklistPromptReply(message?.reply_to_message?.text)) {
    // Javob ham qayta tekshiriladi: savol boshqa chatga forward
    // qilinishi va u yerdan javob berilishi mumkin.
    if (!can("studio.blacklist")) return deny(chatId, keyboard);
    await handleBlacklistName(chatId, text);
    return;
  }

  // Ikkinchi qadam: izoh. Ism savol matnining ichida saqlangan —
  // chat holati baribir hech qayerda yozilmaydi.
  const reasonForName = parseBlacklistReasonPrompt(message?.reply_to_message?.text);
  if (reasonForName || isBlacklistReasonReply(message?.reply_to_message?.text)) {
    if (!can("studio.blacklist")) return deny(chatId, keyboard);
    if (!reasonForName) {
      await sendTelegramMessage(chatId, "Ism o‘qilmadi — qaytadan boshlang.", {
        replyKeyboard: keyboard,
      });
      return;
    }
    await handleBlacklistReason(chatId, reasonForName, text, keyboard);
    return;
  }

  // The CRM lists: one entry per list, reachable as a keyboard button or as a
  // typed command. Both are re-checked against the editorial chat list — a
  // label is just text, and anyone can type it.
  const listKind = CRM_LIST_BY_BUTTON[text] ?? CRM_LIST_BY_COMMAND[command];
  if (listKind) {
    if (!can("studio.crm")) return deny(chatId, keyboard);
    await sendCrmList(chatId, listKind, owner);
    return;
  }

  /*
   * VIP KARTASI — biografiya havolasi yoki inline qidiruvda tanlangan nomzod.
   *
   * Inline natija chatga "👑 Ism + biografiya havolasi" bo'lib tushadi, ya'ni
   * ikkala yo'l bitta tarmoqqa keladi. Ruxsati yo'q odamning havolasi oddiy
   * yordam javobini oladi — nomzod ma'lumoti ochilmaydi.
   */
  if (can("studio.vip")) {
    const reference = parseCandidateReference(text);
    if (reference) {
      await sendVipCard(chatId, reference, ownOnly);
      return;
    }
    if (isLegacyBioLink(text)) {
      await sendTelegramMessage(chatId, VIP_LEGACY_LINK_REPLY, { replyKeyboard: keyboard });
      return;
    }
  }

  // Never leave a message unanswered.
  await sendTelegramMessage(chatId, editorial ? EDITORIAL_HELP_REPLY : HELP_REPLY, {
    replyKeyboard: keyboard,
  });
  console.log("[telegram-webhook] sendMessage success command=help");
}

/**
 * Hudud so'rovini KANALGA joylaydi.
 *
 * NEGA KANALGA, MODERATOR CHATIGA EMAS: tugmali xabar forward
 * qilinganda tugmalarini YO'QOTADI. Ya'ni "botdan olib, kanalga
 * tashlash" bu yerda ishlamaydi — bot kanalga o'zi yozishi va u
 * yerda admin bo'lishi kerak.
 */
async function sendRegionPoll(chatId: number): Promise<void> {
  const channelId = await getChannelId();
  if (channelId == null) {
    await sendTelegramMessage(chatId, CHANNEL_NOT_LINKED_REPLY);
    return;
  }

  const result = await publishRegionVote();
  if (!result.ok) {
    await sendTelegramMessage(chatId, `❌ So‘rov joylanmadi: ${result.error}`);
    console.error(`[telegram-webhook] so‘rov joylanmadi: ${result.error}`);
    return;
  }

  await sendTelegramMessage(
    chatId,
    "✅ So‘rov kanalga joylandi. Odamlar tugmani bosgan sari sonlar o‘zi yangilanadi.",
  );
  console.log(`[telegram-webhook] hudud so‘rovi joylandi message=${result.messageId}`);
}

const CHANNEL_NOT_LINKED_REPLY = [
  "Kanal hali ro‘yxatga olinmagan.",
  "",
  "Kanaldan ISTALGAN bitta postni shu yerga uzating (forward) —",
  "kanal avtomatik saqlanadi. Keyin so‘rov tugmasini qayta bosing.",
  "",
  "Bot kanalda admin bo‘lishi shart.",
].join("\n");

/**
 * Moderator yuborgan ismni qora ro'yxatga kiritadi va o'xshashlarini
 * ko'rsatadi.
 *
 * TARTIB MUHIM: o'xshashlar QO'SHISHDAN OLDIN qidiriladi. Keyin
 * qidirilsa, endigina qo'shilgan yozuvning o'zi "aniq moslik" bo'lib
 * chiqib, ro'yxatni ma'nosiz qilardi.
 */
async function handleBlacklistName(chatId: number, fullName: string): Promise<void> {
  const name = fullName.trim();

  // O'xshashlar SAQLASHDAN OLDIN ko'rsatiladi: moderator izohni
  // yozishdan avval bu takror emasligini ko'rib olsin. Keyin
  // qidirilsa, endigina qo'shilgan yozuvning o'zi "aniq moslik"
  // bo'lib chiqib, ro'yxatni ma'nosiz qilardi.
  const matches = await findSimilarInBlacklist(name);

  await sendTelegramMessage(chatId, buildBlacklistReasonPrompt(name, matches), {
    forceReply: true,
  });
  console.log(`[telegram-webhook] blacklist reason prompt similar=${matches.length}`);
}

/**
 * Ikkinchi qadam: izoh keldi — endi saqlanadi.
 *
 * Yozuv AYNAN shu yerda yaratiladi, birinchi qadamda emas: ism
 * yuborilgan zahoti saqlansak, moderator izohni yozmasdan chiqib
 * ketganida sababsiz yozuv qolib ketardi.
 */
async function handleBlacklistReason(
  chatId: number,
  fullName: string,
  reasonText: string,
  keyboard: string[][] | undefined,
): Promise<void> {
  const reason = normalizeBlacklistReason(reasonText) ?? BLACKLIST_REASON_CONTRACT;
  const matches = await findSimilarInBlacklist(fullName);

  const result = await addToBlacklist({
    fullName,
    intakeId: null,
    reason,
    chatId,
  });

  const text = buildBlacklistResultMessage({
    fullName,
    added: result.ok,
    alreadyListed: result.alreadyListed,
    reason,
    matches,
  });

  // Xato bosilgan bo'lsa darhol qaytarib olish tugmasi — bu yozuv
  // nomzodning maqolasini bloklaydi, ya'ni xatosi qimmatga tushadi.
  const undoData = result.ok && !result.alreadyListed
    ? blacklistRemoveCallbackData(result.nameSlug)
    : null;

  await sendTelegramMessage(chatId, text, {
    ...(undoData
      ? { inlineKeyboard: [[{ text: "↩️ Ro‘yxatdan olib tashlash", callback_data: undoData }]] }
      : { replyKeyboard: keyboard }),
  });
  console.log(
    `[telegram-webhook] blacklist add ok=${result.ok} already=${result.alreadyListed} similar=${matches.length}`,
  );
}

async function deny(chatId: number, keyboard: string[][] | undefined): Promise<void> {
  await sendTelegramMessage(chatId, NOT_AUTHORIZED_REPLY, { replyKeyboard: keyboard });
  console.log("[telegram-webhook] editorial action refused for non-editor chat");
}

/**
 * One tapped inline button.
 *
 * The spinner is cleared first and the slow work runs after: Telegram keeps the
 * button spinning for a few seconds and shows the tapper an error if nothing
 * answers, regardless of what the handler is still doing.
 */
async function handleCallbackQuery(
  query: NonNullable<TelegramUpdate["callback_query"]>,
): Promise<void> {
  const chatId = query.message?.chat?.id ?? null;
  const orgAction = parseOrgCallback(query.data);
  if (orgAction) {
    await handleOrgCallback(query, orgAction);
    return;
  }
  if (!query.from?.id || !await isSubscriberApproved(query.from.id)) {
    await safeAnswerCallback(query.id, "Admin ruxsati kerak");
    return;
  }

  const vipAction = parseVipCallback(query.data);
  if (vipAction) {
    const vipAccess = chatId == null ? null : await getChatAccess(chatId);
    if (chatId == null || !vipAccess?.permissions.has("studio.vip")) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    await handleVipCallback({
      callbackQueryId: query.id,
      action: vipAction,
      chatId,
      messageId: query.message?.message_id ?? null,
      fromName: query.from?.first_name ?? null,
      ownOnly: vipAccess.ownOnly,
    });
    return;
  }

  const listPage = parseCrmListCallback(query.data);
  if (listPage) {
    if (chatId == null || !(await isEditorialChat(chatId, "studio.crm"))) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    await safeAnswerCallback(query.id);
    const messageId = query.message?.message_id ?? null;
    // Live data on every tap: the page is re-queried, never paged from a cached
    // snapshot, so a candidate published a minute ago is already in the list.
    const { ownOnly } = await getChatAccess(chatId);
    const page = await buildCrmListPage(listPage.kind, listPage.page, listPage.period, ownOnly ? chatId : null);
    if (messageId == null) {
      await sendTelegramMessage(chatId, page.text, {
        inlineKeyboard: page.keyboard.length > 0 ? page.keyboard : undefined,
      });
    } else {
      // Editing keeps one message per list instead of a new one per tap.
      await editTelegramMessageText(chatId, messageId, page.text, {
        inlineKeyboard: page.keyboard,
      });
    }
    console.log(
      `[telegram-webhook] crm list ${listPage.kind} period=${page.period} page=${page.page}/${page.pageCount}`,
    );
    return;
  }

  /*
   * "KANALGA QO'YILDIMI?" — javob.
   *
   * Savol RASM bilan yuborilgan, shuning uchun javob `editMessageCaption`
   * bilan yoziladi: `editMessageText` rasm ostida "there is no text in the
   * message to edit" bilan rad etiladi va tugma joyida qolib ketardi.
   */
  /*
   * KANALDAGI OVOZ.
   *
   * BU YERDA TAHRIRIYAT TEKSHIRUVI YO'Q va bu ataylab: ovozni
   * kanalning HAR BIR obunachisi beradi, ular esa tahririyat
   * ro'yxatida bo'lmaydi. Tekshiruv qo'yilsa, so'rovga faqat
   * moderatorlar javob bera olardi.
   *
   * Himoya boshqa joyda: bitta odam bitta ovoz (unikal indeks) va
   * callback faqat bizning `rv:` prefiksimizni qabul qiladi.
   */
  const voteKey = parseVoteCallback(query.data);
  if (voteKey) {
    const voterId = query.from?.id ?? null;
    const messageId = query.message?.message_id ?? null;
    if (chatId == null || messageId == null || voterId == null) {
      await safeAnswerCallback(query.id);
      return;
    }

    const outcome = await recordRegionVote({
      chatId,
      messageId,
      telegramUserId: voterId,
      optionKey: voteKey,
    });
    // Javob DARHOL chiqadi va Telegram uni cheklamaydi — son shu
    // yerda ko'rinadi, xabar tahriri esa sekinroq bo'lishi mumkin.
    await safeAnswerCallback(query.id, outcome.ack);
    return;
  }

  /*
   * ANKETA HAVOLASI — jins tanlandi.
   *
   * Ism BOT XABARINING MATNIDAN o'qiladi. Havola yaratilgach xabar
   * tahrirlanadi va ism belgisi undan yo'qoladi — shuning uchun
   * ikkinchi marta bosilsa ism topilmaydi va ikkinchi anketa
   * YARATILMAYDI.
   */
  const gender = parseIntakeGenderCallback(query.data);
  if (gender) {
    if (chatId == null || !(await isEditorialChat(chatId, "studio.intake_link"))) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    const fullName = parseNameFromGenderPrompt(query.message?.text ?? null);
    if (!fullName) {
      await safeAnswerCallback(query.id, "Havola allaqachon yaratilgan");
      return;
    }

    await safeAnswerCallback(query.id, "Yaratilmoqda…");
    const outcome = await createIntakeLinkFromBot({
      fullName,
      gender,
      origin: "post_bot",
      creatorChatId: chatId,
    });

    const messageId = query.message?.message_id ?? null;
    const sendOptions = outcome.parseMode ? { parseMode: outcome.parseMode } : {};
    if (messageId != null) {
      // Tugmalar OLIB TASHLANADI: qayta bosilsa tushunarsiz natija
      // bo'lardi, va yuqoridagi ism belgisi ham yo'qoladi.
      await editTelegramMessageText(chatId, messageId, outcome.text, sendOptions);
    } else {
      await sendTelegramMessage(chatId, outcome.text, sendOptions);
    }
    console.log(`[telegram-webhook] anketa havolasi: ok=${outcome.ok}`);
    return;
  }

  const channelPostId = parseChannelConfirmCallback(query.data);
  if (channelPostId) {
    if (chatId == null || !(await isEditorialChat(chatId, "studio.channel"))) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    const outcome = await confirmChannelPost(channelPostId, query.from?.id ?? null);
    await safeAnswerCallback(query.id, outcome.text);

    const messageId = query.message?.message_id ?? null;
    if (messageId != null) {
      // Tugma OLIB TASHLANADI: qolib ketsa, hal bo'lgan savolga ikkinchi
      // marta bosiladi va javob tushunarsiz bo'lardi.
      try {
        await editTelegramMessageCaption(
          chatId,
          messageId,
          buildChannelConfirmedCaption(outcome.fullName),
        );
      } catch (err) {
        console.error(
          "[telegram-webhook] channel caption edit failed",
          err instanceof Error ? err.message : err,
        );
      }
    }
    console.log(`[telegram-webhook] channel confirm post=${channelPostId} → ${outcome.ok}`);
    return;
  }

  const blacklistId = parseBlacklistCallback(query.data);
  if (blacklistId) {
    if (chatId == null || !(await isEditorialChat(chatId, "studio.blacklist"))) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    const outcome = await handleBlacklistCallback({
      intakeId: blacklistId,
      chatId,
      messageId: query.message?.message_id ?? null,
      fromUserId: query.from?.id ?? null,
      callbackQueryId: query.id,
    });
    console.log(`[telegram-webhook] blacklist → ${outcome}`);
    return;
  }

  const removeSlug = parseBlacklistRemoveCallback(query.data);
  if (removeSlug) {
    if (chatId == null || !(await isEditorialChat(chatId, "studio.blacklist"))) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    await safeAnswerCallback(query.id, "Olib tashlanmoqda…");
    await removeFromBlacklistBySlug(removeSlug);
    const messageId = query.message?.message_id ?? null;
    if (messageId != null) {
      // Tugma olib tashlanadi: bir marta bosiladigan amal ikkinchi
      // marta bosilib, tushunarsiz natija bermasin.
      await editTelegramMessageText(
        chatId,
        messageId,
        "↩️ Yozuv qora ro‘yxatdan olib tashlandi.",
      );
    } else {
      await sendTelegramMessage(chatId, "↩️ Yozuv qora ro‘yxatdan olib tashlandi.");
    }
    console.log(`[telegram-webhook] blacklist removed slug=${removeSlug}`);
    return;
  }

  const undoId = parsePaymentUndoCallback(query.data);
  if (undoId) {
    // Reverting a confirmation is an editorial action like any other, and the
    // inline keyboard it came from could have been forwarded anywhere.
    if (chatId == null || !(await isEditorialChat(chatId, "studio.payments"))) {
      await safeAnswerCallback(query.id, "Ruxsat yo‘q");
      return;
    }
    await safeAnswerCallback(query.id, "Bekor qilinmoqda…");
    const outcome = await undoPaymentConfirmation(undoId);
    await sendTelegramMessage(chatId, outcome.text);
    console.log(`[telegram-webhook] payment undo → ${outcome.ok ? "ok" : "refused"}`);
    return;
  }

  const payment = parsePaymentCallback(query.data);
  if (!payment) {
    await safeAnswerCallback(query.id);
    console.log("[telegram-webhook] callback ignored: unknown data");
    return;
  }

  if (chatId == null || !(await isEditorialChat(chatId, "studio.payments"))) {
    await safeAnswerCallback(query.id, "Ruxsat yo‘q");
    return;
  }

  const outcome = await handlePaymentCallback({
    intakeId: payment.intakeId,
    paid: payment.paid,
    chatId,
    messageId: query.message?.message_id ?? null,
    fromUserId: query.from?.id ?? null,
    callbackQueryId: query.id,
  });
  console.log(`[telegram-webhook] payment callback ${payment.paid ? "yes" : "no"} → ${outcome}`);
}

async function safeAnswerCallback(id: string, text?: string): Promise<void> {
  try {
    await answerCallbackQuery(id, text);
  } catch (err) {
    console.error("[telegram-webhook] answerCallbackQuery failed", err instanceof Error ? err.message : err);
  }
}

export { editTelegramMessageText };
export type { InlineButton };
