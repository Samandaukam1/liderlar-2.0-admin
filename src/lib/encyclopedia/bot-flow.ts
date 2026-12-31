import "server-only";
import { buildIntakeBaseUrl } from "@/lib/intake/intake-base-url";
import { cleanNameInput } from "@/lib/intake/intake-link-messages";
import { answerCallbackQuery, editTelegramMessageText, sendTelegramMessage } from "@/lib/post-studio/telegram-api";
import { validateFullName } from "@/lib/sales/flow/full-name";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/tokens";
import {
  chooseKeyboard, choosePrompt, genderKeyboard, genderPrompt, LINK_FAILED, linkedMessage, namePrompt, NO_SCOPE, ORG_COMMAND, parseGenderPrompt, parseNamePrompt, parseOrgStart, PRIVATE_ONLY,
  resultMessage, type OrgCallback, type OrgScope,
} from "./bot-messages";
import { createOrgIntakeLink } from "./intake-bridge";

/**
 * Tashkilot admini oqimi Liderlar.uz obunachilar ro'yxatiga BOG'LIQ EMAS:
 * u post botiga a'zo bo'lmaydi va tahririyat ruxsatlarini olmaydi. Yagona
 * huquq manbai — `encyclopedia_admins.telegram_id`.
 */
async function scopesOf(telegramId: number): Promise<OrgScope[]> {
  const { data, error } = await createSupabaseAdminClient().rpc("encyclopedia_telegram_scopes", { p_telegram_id: telegramId, p_permission: "applications.link" });
  if (error) throw new Error(error.message);
  return (data ?? []) as OrgScope[];
}

export interface OrgBotMessage { chatId: number; from: { id: number; username?: string }; text: string; command: string; replyText?: string | null }

/** `true` — xabar tashkilot oqimiga tegishli edi va javob berildi. */
export async function handleOrgMessage(message: OrgBotMessage): Promise<boolean> {
  const token = parseOrgStart(message.text);
  const slug = parseNamePrompt(message.replyText);
  if (!token && message.command !== ORG_COMMAND && !slug) return false;
  // Guruhda chat id odam id siga teng emas: havola va ariza guruhga chiqib ketmasin.
  if (message.chatId !== message.from.id) {
    await sendTelegramMessage(message.chatId, PRIVATE_ONLY);
    return true;
  }

  if (token) {
    const { data, error } = await createSupabaseAdminClient().rpc("encyclopedia_link_telegram", { p_token_hash: hashToken(token), p_telegram_id: message.from.id, p_username: message.from.username ?? null });
    const result = data as { ok?: boolean; name?: string } | null;
    if (error) console.error("[org-bot] ulash:", error.message);
    await sendTelegramMessage(message.chatId, result?.ok && result.name ? linkedMessage(result.name) : LINK_FAILED);
    return true;
  }

  const scopes = await scopesOf(message.from.id);
  if (!scopes.length) {
    await sendTelegramMessage(message.chatId, NO_SCOPE);
    return true;
  }
  if (!slug) {
    if (scopes.length === 1) await sendTelegramMessage(message.chatId, namePrompt(scopes[0]), { forceReply: true });
    else await sendTelegramMessage(message.chatId, choosePrompt, { inlineKeyboard: chooseKeyboard(scopes) });
    return true;
  }
  const scope = scopes.find((s) => s.slug === slug);
  if (!scope) {
    await sendTelegramMessage(message.chatId, NO_SCOPE);
    return true;
  }
  const checked = validateFullName(cleanNameInput(message.text));
  if (!checked.ok) await sendTelegramMessage(message.chatId, namePrompt(scope, checked.reason ?? "noto‘g‘ri format"), { forceReply: true });
  else await sendTelegramMessage(message.chatId, genderPrompt(scope, checked.fullName), { inlineKeyboard: genderKeyboard(scope.encyclopedia_id) });
  return true;
}

/** Bir xil tugmaning takror bosilishi yoki Telegram qayta yuborgan yangilanish ikkinchi anketa ochmasin. */
async function justCreated(encyclopediaId: string, telegramId: number, fullName: string): Promise<boolean> {
  const { data } = await createSupabaseAdminClient().from("encyclopedia_applications").select("id").eq("encyclopedia_id", encyclopediaId).eq("created_by_telegram_id", telegramId)
    .eq("full_name", fullName).gt("created_at", new Date(Date.now() - 2 * 60_000).toISOString()).limit(1);
  return Boolean(data?.length);
}

export async function handleOrgCallback(query: { id: string; from?: { id: number }; message?: { chat?: { id?: number }; message_id?: number; text?: string } }, action: OrgCallback): Promise<void> {
  const chatId = query.message?.chat?.id;
  const messageId = query.message?.message_id;
  const answer = (text?: string) => answerCallbackQuery(query.id, text).catch(() => undefined);
  if (!query.from?.id || chatId !== query.from.id || messageId === undefined) { await answer("Ruxsat yo‘q"); return; }
  const scope = (await scopesOf(query.from.id)).find((s) => s.encyclopedia_id === action.encyclopediaId);
  if (!scope) { await answer("Ruxsat yo‘q"); return; }

  if (action.step === "choose") {
    await answer();
    await sendTelegramMessage(chatId, namePrompt(scope), { forceReply: true });
    return;
  }
  const checked = validateFullName(parseGenderPrompt(query.message?.text) ?? "");
  if (!checked.ok) { await answer("Havola allaqachon yaratilgan"); return; }
  if (await justCreated(scope.encyclopedia_id, query.from.id, checked.fullName)) { await answer("Havola hozirgina yaratildi"); return; }
  await answer("Yaratilmoqda…");
  const created = await createOrgIntakeLink({
    encyclopediaId: scope.encyclopedia_id, fullName: checked.fullName, gender: action.gender, source: "telegram_link", actorId: scope.user_id, telegramId: query.from.id, baseUrl: await buildIntakeBaseUrl(),
  });
  if (created.ok) await editTelegramMessageText(chatId, messageId, resultMessage({ organization: scope.name, link: created.link }), { parseMode: "HTML" });
  else await editTelegramMessageText(chatId, messageId, `❌ Havola yaratilmadi: ${created.error}`);
}
