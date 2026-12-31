/**
 * TELEGRAM: TASHKILOT ADMINI UCHUN ANKETA HAVOLASI — sof modul.
 *
 * Liderlar.uz tahririyatining `ilg:` oqimi bilan bir xil naqsh (holat
 * suhbatning o'zida), lekin alohida prefiks va alohida ruxsat bilan:
 *   /tashkilot -> ensiklopediya tanlash -> ism -> jins -> havola.
 *
 * Xabardagi slug va tugmadagi UUID — faqat ISHORA. Har qadamda server
 * `encyclopedia_telegram_scopes` bilan shu Telegram ID ning o'sha
 * tashkilotda hozir ham ruxsati borligini qayta tekshiradi.
 */
export const ORG_COMMAND = "/tashkilot";
const HEADER = "🏛 TASHKILOT ANKETASI";
const ORG_MARKER = "Ensiklopediya: ";
const NAME_MARKER = "Nomzod: ";
const PREFIX = "org:";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export interface OrgScope { encyclopedia_id: string; slug: string; name: string; user_id: string }
export type OrgGender = "male" | "female";
type Keyboard = { text: string; callback_data: string }[][];

/** `/start org_<43 belgi>` — panelda yaratilgan bir martalik ulash kaliti. */
export function parseOrgStart(text: string | null | undefined): string | null {
  return (text ?? "").trim().match(/^\/start(?:@\w+)?\s+org_([A-Za-z0-9_-]{43})$/)?.[1] ?? null;
}

export const LINK_FAILED = "Havola yaroqsiz yoki muddati tugagan. Paneldagi “Botni ulash” tugmasi orqali yangisini oching.";
export const linkedMessage = (name: string) => `✅ Telegram ulandi: ${name}\n\n${ORG_COMMAND} — nomzodga anketa havolasi yaratish.\nYangi arizalar haqida shu yerga xabar keladi.`;
export const NO_SCOPE = "Telegram akkauntingiz birorta faol ensiklopediyaga ulanmagan yoki havola yaratishga ruxsatingiz yo‘q. Tashkilot panelidagi “Botni ulash” tugmasini bosing.";
export const PRIVATE_ONLY = "Bu buyruq faqat bot bilan shaxsiy chatda ishlaydi.";

export const choosePrompt = `${HEADER}\n\nQaysi ensiklopediya uchun havola kerak?`;
export function chooseKeyboard(scopes: readonly OrgScope[]): Keyboard {
  return scopes.slice(0, 40).map((s) => [{ text: s.name.slice(0, 60), callback_data: `${PREFIX}c:${s.encyclopedia_id}` }]);
}

export function namePrompt(scope: Pick<OrgScope, "name" | "slug">, reason?: string): string {
  return [HEADER, "", `${ORG_MARKER}${scope.name} [${scope.slug}]`, "", ...(reason ? [`Ism qabul qilinmadi: ${reason}.`] : []), "Nomzodning to‘liq F.I.Sh.ini shu xabarga javob qilib yozing.", "Masalan: Karimov Aziz Abdullayevich"].join("\n");
}

/** Ism savoliga javobmi — bo'lsa qaysi slug. Jins savoliga yozilgan javob bu yerga tushmaydi. */
export function parseNamePrompt(text: string | null | undefined): string | null {
  const value = text ?? "";
  if (!value.startsWith(HEADER) || value.includes(`\n${NAME_MARKER}`)) return null;
  return value.match(new RegExp(`\\n${ORG_MARKER}.*\\[([a-z0-9-]{3,40})\\]`))?.[1] ?? null;
}

export function genderPrompt(scope: Pick<OrgScope, "name" | "slug">, fullName: string): string {
  return [HEADER, "", `${ORG_MARKER}${scope.name} [${scope.slug}]`, `${NAME_MARKER}${fullName}`, "", "Jinsini tanlang:"].join("\n");
}
export function parseGenderPrompt(text: string | null | undefined): string | null {
  if (!(text ?? "").startsWith(HEADER)) return null;
  return text!.match(new RegExp(`\\n${NAME_MARKER}(.+)`))?.[1]?.trim() || null;
}
export const genderKeyboard = (encyclopediaId: string): Keyboard => [[
  { text: "👨 Erkak", callback_data: `${PREFIX}m:${encyclopediaId}` }, { text: "👩 Ayol", callback_data: `${PREFIX}f:${encyclopediaId}` },
]];

export type OrgCallback = { step: "choose"; encyclopediaId: string } | { step: "gender"; gender: OrgGender; encyclopediaId: string };
export function parseOrgCallback(data: string | null | undefined): OrgCallback | null {
  const match = (data ?? "").match(new RegExp(`^${PREFIX}([cmf]):(${UUID})$`));
  if (!match) return null;
  return match[1] === "c" ? { step: "choose", encyclopediaId: match[2] } : { step: "gender", gender: match[1] === "m" ? "male" : "female", encyclopediaId: match[2] };
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Bitta bosishda nusxalanadigan tayyor xabar. Nomzod belgisi YO'Q — qayta bosish ikkinchi anketa yaratmaydi. */
export function resultMessage(input: { organization: string; link: string }): string {
  return `<pre>${escapeHtml(`${input.organization} ensiklopediyasi uchun anketa:\n${input.link}\n\nHavola vaqtinchalik va faqat siz uchun. Anketani to‘ldirib, oxirida “Yuborish” tugmasini bosing.`)}</pre>`;
}
