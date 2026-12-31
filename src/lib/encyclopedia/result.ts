import { ZodError } from "zod";

export type ActionResult<T = unknown> = ({ ok: true; message?: string } & T) | { ok: false; error: string };

const UNIQUE_MESSAGES: readonly [RegExp, string][] = [
  [/encyclopedias_slug/, "Bu manzil (slug) band. Boshqasini tanlang."],
  [/encyclopedia_domains/, "Bu domen allaqachon qo‘shilgan."],
  [/encyclopedia_articles/, "Bu manzilli maqola bor. Slugni o‘zgartiring."],
  [/encyclopedia_types/, "Bu tur allaqachon bor."],
];

/** Baza xatosini odam tiliga o'giradi. Ichki matn jurnalga, foydalanuvchiga — tushunarlisi. */
export function errorText(error: unknown): string {
  if (error instanceof ZodError) return error.issues[0]?.message ?? "Forma to‘liq emas";
  const e = error as { code?: string; message?: string; name?: string };
  const message = e?.message ?? String(error);
  if (e?.code === "23505") return UNIQUE_MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? (/^[A-ZO‘Q]/.test(message) && !/duplicate key/.test(message) ? message : "Bunday yozuv allaqachon bor.");
  if (e?.code === "42501") return /row-level security|permission denied/.test(message) ? "Bu amal uchun ruxsatingiz yo‘q" : message;
  if (e?.code === "23514") return /violates check constraint/.test(message) ? "Maydonlardan biri noto‘g‘ri to‘ldirilgan" : message;
  if (e?.code === "23503") return "Bog‘langan yozuv topilmadi";
  return message.slice(0, 300);
}

/**
 * Action tanasini o'rab, istalgan xatoni natijaga aylantiradi. Next'ning
 * redirect/notFound signallari (digest) ushlanmaydi.
 */
export async function run<T extends object>(work: () => Promise<T & { message?: string }>): Promise<ActionResult<T>> {
  try {
    return { ok: true, ...(await work()) };
  } catch (error) {
    if (typeof (error as { digest?: unknown })?.digest === "string") throw error;
    const known = error instanceof ZodError || (error as Error)?.name === "OrgError";
    if (!known) console.error("[encyclopedia]", (error as Error)?.message ?? error);
    return { ok: false, error: errorText(error) };
  }
}

/** Supabase javobidan xatoni otadi. */
export function must<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  return result.data;
}
