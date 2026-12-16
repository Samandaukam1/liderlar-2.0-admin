import { ARTICLE_MEDIA_PROMPT, ONLINE_IMPORT_RULES, articleImagesSchema, mediaDocumentError } from "./media-document.ts";
import { z } from "zod";
import { nameSkeleton } from "../vip/bot-search.ts";

export const IMPORT_DRAFT_KEY = "liderlar-online-import-v1";
export const importDocumentSchema = z.object({
  images: articleImagesSchema,
  author_name: z.string().min(1, "Muallif ismini kiriting.").max(200),
  title: z.string().min(5, "Sarlavha kamida 5 belgi bo‘lsin.").max(300),
  summary: z.string().min(1, "Annotatsiya matni kerak. Ko‘rsatmaslik uchun kalitni o‘chiring.").max(400, "Annotatsiya 400 belgidan oshmasin."),
  // Deliberately no trim, replacements or normalization: source text stays byte-for-byte as pasted.
  content_markdown: z.string().max(200_000).refine(value => value.trim().length >= 200, "Maqola kamida 200 belgidan iborat bo‘lsin."),
}).strict().superRefine((doc, ctx) => { const error = mediaDocumentError(doc); if (error) ctx.addIssue({ code: "custom", message: error }); });
export type ImportDocument = z.infer<typeof importDocumentSchema>;
export interface ImportAuthor { id: string; full_name: string; slug: string; avatar_url: string | null; region: string | null; exact: boolean; }
export function parseImportDocument(source: string): { ok: true; document: ImportDocument } | { ok: false; error: string } {
  if (source.length > 1_000_000) return { ok: false, error: "JSON juda katta." };
  try {
    const text = source.trim().replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```$/, "");
    const result = importDocumentSchema.safeParse(JSON.parse(text));
    return result.success ? { ok: true, document: result.data } : { ok: false, error: result.error.issues[0]?.message ?? "JSON maydonlarini tekshiring." };
  } catch { return { ok: false, error: "JSON o‘qilmadi. AI bergan to‘liq JSON’ni joylang." }; }
}
export function isExactImportAuthor(a: string, b: string) { return nameSkeleton(a) === nameSkeleton(b); }
export function isWideBanner(width: number, height: number) {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 && width <= 12000 && height <= 12000 && width * height <= 40_000_000 && Math.abs(width / height - 16 / 9) < 0.01;
}

export const ONLINE_ARTICLE_IMPORT_PROMPT = `Siz Liderlar.uz / Liderlar Online uchun DOCX yoki PDF hujjatni tuzilmaga ajratasiz. Biriktirilgan hujjat yagona asl manba.

QAT’IY QOIDALAR:
1. Asosiy maqola matnidagi BIRORTA SO‘Z, HARF, RAQAM, TINISH BELGISI YOKI ULARNING TARTIBINI O‘ZGARTIRMANG. Imlo xatolarini ham TUZATMANG. Tarjima, qayta yozish, qisqartirish, jumla qo‘shish, xulosa yoki manba to‘qish TAQIQLANADI. Matnni fayldan aynan ko‘chiring. O‘qilmagan matnni taxmin qilmang: fayl o‘qilmasa JSON o‘rniga aniq xabar bering.
2. Ilmiy maqolada asosiy matn “Kirish” sarlavhasidan boshlanadi va “Foydalanilgan adabiyotlar” ro‘yxatining ENG OXIRGI BANDI ham kiritiladi. Bu chegaralar bo‘lsa ulardan tashqaridagi materialni body’ga qo‘shmang. “Kalit so‘zlar”, “Keywords”, “Ключевые слова”, muallif kontaktlari, tashkilot, UDK va annotatsiyani body’ga kiritmang. Adabiyotlar manzillari, raqamlar va havolalar o‘z holicha qoladi.
3. “Kirish” yoki adabiyotlar bo‘limi bo‘lmagan she’r, hikoya va boshqa asarda mavjud bo‘lmagan bo‘limlarni YASAMANG. Asarning o‘zini to‘liq oling; muallif va sarlavha alohida maydonlarga ajratiladi. She’rning misralari va bandlari o‘zgarmasin.
4. Faqat ketma-ket ortiqcha bo‘shliqlar va texnik qator uzilishlarini tartiblang. So‘zlar orasidagi zarur bo‘shliqni olib tashlamang yoki so‘zni bo‘lmang. She’rdagi misra/band ajralishi va ma’noli chekinishlar saqlansin.
5. Faqat mavjud sarlavha va matnni Liderlar Online qo‘llaydigan belgilar bilan formatlang: ## sarlavha, ### kichik sarlavha, **qalin**, *kursiv*, > iqtibos, - ro‘yxat. Bu belgilar matnga bezak qo‘shishi mumkin, lekin asl yozuvning harf-so‘zlari va tinish belgilari o‘zgarmaydi. Oddiy *, #, > va boshqa maxsus belgi format emas, asl matn bo‘lsa teskari qiya chiziq bilan qochiring. Xom HTML, <tag>, boshqa qo‘llab-quvvatlanmaydigan format ishlatmang. Asl raqamlangan adabiyotlar bandlarining raqamlarini saqlang.
6. author_name — fayldagi muallifning to‘liq ismi; title — fayldagi sarlavha. Taxminiy muallif yoki sarlavha to‘qimang, topilmasa aniqlashtirishni so‘rang.
7. summary — aslda annotatsiya bo‘lsa aynan o‘sha matn (400 belgidan uzun bo‘lsa so‘ramasdan mazmunini saqlab 400 belgigacha qisqartiring). Annotatsiya bo‘lmasa faqat maqoladagi mazmunga tayangan, yangi fakt qo‘shilmagan, ravon 2-3 gapli annotatsiya yarating (400 belgigacha). summary HECH QACHON null yoki bo‘sh bo‘lmasin. Bu alohida maydon; body’ga kiritilmaydi. She’rda ham summary beriladi, admin uni ko‘rsatmaslikni tanlashi mumkin.

NATIJA 1: Shu 4 asosiy maydon va kerak bo‘lsa images maydonli BITTA to‘liq JSON’ni bitta json kod blokida bering. \\n kabi JSON qochirishlarini to‘g‘ri yozing. Matnni tugatmasdan “davomi”, “...” yoki o‘rinbosar ishlatmang:
{
  "author_name": "Fayldagi to‘liq muallif ismi",
  "title": "Fayldagi sarlavha",
  "summary": "Annotatsiya",
  "content_markdown": "Kirishdan adabiyotlarning oxirigacha bo‘lgan aynan asl matn; yoki asarning o‘zi to‘liq"
}

NATIJA 2: JSON’dan ALOHIDA, maqola mavzusiga mos professional 16:9 banner RASM yarating (1600×900 px). Bannerda JSON’dagi sarlavhani aynan, xatosiz va chetlardan xavfsiz masofada yozing; o‘qilishi oson, sifatli va Liderlar Online nashriga mos bo‘lsin. Rasmni JSON ichiga base64/URL tarzida qo‘ymang. Rasm yaratish imkoni bo‘lmasa buni ayting va alohida rasm prompti bering; mavjud bo‘lmagan rasmni tayyor deb da’vo qilmang.

YAKUNIY TEKSHIRUV: Format belgilarini va ruxsat etilgan ortiqcha whitespace farqini hisobga olmaganda, content_markdown fayldagi tanlangan asosiy matn bilan so‘zma-so‘z, harfma-harf va tinish belgilarigacha mos bo‘lsin. Kalit so‘zlar va oldingi xizmat ma’lumotlari chiqarilgan, adabiyotlarning eng oxirgi bandi saqlangan bo‘lsin.\n\n${ARTICLE_MEDIA_PROMPT}\n\n${ONLINE_IMPORT_RULES}`;

/** Resume only the remaining audited editorial steps after a failed/retried request. */
export async function finishImportedPublication(state: string, run: (action: "approve" | "publish") => Promise<{ ok: true } | { ok: false; error: string }>) {
  if (state === "published") return { ok: true } as const;
  if (!["submitted", "in_review", "approved"].includes(state)) return { ok: false, error: "Maqola holati o‘zgargan. Maqolalar bo‘limidan tekshiring." } as const;
  if (state !== "approved") {
    const approved = await run("approve");
    if (!approved.ok) return approved;
  }
  return run("publish");
}
