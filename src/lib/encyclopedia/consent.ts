/** Tashkilot anketasining roziligi va voyaga yetmaganlar qoidasi. SOF modul. */

export const ORG_CONSENT_VERSION = "org-v1";

export const orgConsentText = (organization: string) =>
  `Kiritgan ma’lumotlarim va rasmim “${organization}” ensiklopediyasida ko‘rib chiqilishi va tasdiqlangach e’lon qilinishiga roziman. Bu ma’lumotlar Liderlar.uz platformasida saqlanadi; ularni tahrirlash yoki o‘chirishni istalgan vaqtda so‘rashim mumkin.`;

export interface GuardianDetails { isMinor: boolean; guardianName: string | null; guardianPhone: string | null }

export function parseGuardian(body: Record<string, unknown>): { ok: true; value: GuardianDetails } | { ok: false; errors: string[] } {
  if (body.is_minor !== true) return { ok: true, value: { isMinor: false, guardianName: null, guardianPhone: null } };
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const name = text(body.guardian_name, 160);
  const phone = text(body.guardian_phone, 40);
  const errors: string[] = [];
  if (name.length < 5) errors.push("Ota-ona yoki vasiyning ism-familiyasini yozing");
  if (phone.replace(/\D/g, "").length < 9) errors.push("Ota-ona yoki vasiyning telefon raqamini yozing");
  if (body.guardian_consent !== true) errors.push("Ota-ona yoki vasiy roziligini belgilang");
  return errors.length ? { ok: false, errors } : { ok: true, value: { isMinor: true, guardianName: name, guardianPhone: phone } };
}
