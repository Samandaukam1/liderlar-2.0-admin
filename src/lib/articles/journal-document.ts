import { ARTICLE_MEDIA_PROMPT, articleImagesSchema, mediaDocumentError } from "./media-document.ts";
import { z } from "zod";

const person = z.object({
  full_name: z.string().min(1).max(300),
  affiliation_lines: z.array(z.string().min(1).max(1000)).max(12),
}).strict();
export const journalDocumentSchema = z.object({
  images: articleImagesSchema,
  title: z.string().min(1).max(1000),
  authors: z.array(person).min(1).max(10),
  scientific_supervisor: person.nullable(),
  abstract: z.string().max(20000).nullable(),
  keywords: z.string().max(6000).nullable(),
  content_markdown: z.string().min(1).max(200000),
}).strict().superRefine((doc, ctx) => { const error = mediaDocumentError(doc); if (error) ctx.addIssue({ code: "custom", message: error }); });
export type JournalDocument = z.infer<typeof journalDocumentSchema>;
export const JOURNAL_JSON_MAX_BYTES = 1200000;

export function parseJournalDocument(raw: string): { ok: true; document: JournalDocument } | { ok: false; error: string } {
  if (new TextEncoder().encode(raw).length > JOURNAL_JSON_MAX_BYTES) return { ok: false, error: "JSON juda katta (1,2 MB gacha)." };
  try {
    const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = journalDocumentSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return { ok: false, error: `${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message ?? "JSON maydonlarini tekshiring."}` };
    if (!parsed.data.title.trim() || !parsed.data.content_markdown.trim() || parsed.data.authors.some(author => !author.full_name.trim())) return { ok: false, error: "Sarlavha, muallif va maqola matni bo‘sh bo‘lmasin." };
    return { ok: true, document: parsed.data };
  } catch { return { ok: false, error: "JSON o‘qilmadi. ChatGPT bergan to‘liq JSON’ni joylang." }; }
}
export function journalFilename(title: string): string {
  return `${title.normalize("NFKC").replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 100) || "liderlar-online-maqola"}.pdf`;
}

export const JOURNAL_EXTRACTION_PROMPT = `Siz Liderlar Online jurnalining PDF maketi uchun DOCX hujjatni JSON’ga ajratasiz. Biriktirilgan DOCX yagona manba. PDF yoki rasm yaratmang: ularni tizim tayyor JSON’dan yaratadi.

QOIDALAR:
1. Matnni to‘liq va aynan oling: so‘z, harf, raqam, tinish belgisi, imlo xatosi, havola yoki faktni o‘zgartirmang. Tarjima, qisqartirish, yangi xulosa yoki manba qo‘shish mumkin emas. O‘qilmagan qismlarni taxmin qilmang. Fayl o‘qilmasa faqat “DOCX faylni o‘qib bo‘lmadi. Qayta yuboring.” deb yozing.
2. title — fayldagi sarlavha. authors — barcha mualliflar, manbadagi tartibda. full_name — to‘liq ism. affiliation_lines — har bir muallifning universiteti, fakulteti, yo‘nalishi, bosqichi, guruhi, lavozimi, ilmiy unvoni, elektron pochtasi va boshqa tegishli ma’lumotlari: manbada borlarini to‘liq, alohida satrlarda saqlang. Yo‘q ma’lumotni to‘qimang. Ism va lavozimni ikki marta takrorlamang; masalan “026/15-guruh talabasi” alohida satr, ism full_name’da bo‘lsin.
3. scientific_supervisor — faqat manbada aniq ilmiy rahbar deb ko‘rsatilgan shaxs. Uning full_name va affiliation_lines maydonlari ham xuddi shunday. Ilmiy rahbar bo‘lmasa null. Muallifni o‘zboshimchalik bilan ilmiy rahbarga aylantirmang.
4. abstract — annotatsiyaning TO‘LIQ asl matni. PDF uchun 400 belgi cheklovi YO‘Q: qisqartirmang, yangidan yozmang. “Annotatsiya:” yorlig‘ini maydonga kiritmang. Annotatsiya bo‘lmasa null. keywords — kalit so‘zlarning to‘liq asl matni, tartibi va tinish belgilari bilan; “Kalit so‘zlar:” yorlig‘isiz. Bo‘lmasa null. Boshqa tillardagi qo‘shimcha annotatsiya/keywords bo‘lsa, yo‘qotmasdan o‘z yorlig‘i va asl tartibi bilan content_markdown boshida saqlang.
5. content_markdown — sarlavha, muallif/rahbar ma’lumotlari va alohida ajratilgan annotatsiya/keywords’dan keyingi maqolaning TO‘LIQ matni, oxirgi adabiyot bandigacha. Faqat “Kirish” bo‘limini izlab oldingi asosiy matnni tashlab ketmang. Mavjud bo‘lmagan Kirish, Xulosa yoki Adabiyotlar bo‘limini yasamang. Muallifni, annotatsiyani va kalit so‘zlarni body ichida takrorlamang.
6. Abzatslarni bo‘sh qator bilan ajrating. Mavjud bob/bo‘lim sarlavhalarini, jumladan “Kirish”, “Xulosa” va “Foydalanilgan adabiyotlar”ni alohida qatorda ## bilan, kichik sarlavhalarni ### bilan belgilang: PDF’da ular qalin chiqadi. Faqat aslda mavjud sarlavhalarni belgilang, oddiy gaplarni sarlavhaga aylantirmang. Qalin yozuvni **...**, kursivni *...*, iqtibosni >, ro‘yxatni - bilan belgilash mumkin. Bu format belgilari asl so‘zlarni o‘zgartirmasin. She’rning misralari va bandlari aynan saqlansin. HTML ishlatmang. Jadval bo‘lsa barcha ustun nomlari, katak qiymatlari va qatorlar tartibini saqlab Markdown jadvalga o‘tkazing. Hech bir katakni tashlab ketmang va yangi qiymat yasamang.
7. Raqamlangan ro‘yxatlar, ayniqsa foydalanilgan adabiyotlardagi 1., 2., 3. kabi raqamlar content_markdown ichida aniq matn sifatida saqlansin. Word avtomatik raqamlari oddiy abzats matnida ko‘rinmasligi mumkin: DOCX’dagi numbering.xml va abzats/uslub raqamlash ma’lumotlarini ham tekshiring. Aslda ko‘rinadigan raqam, belgi, ketma-ketlik va qayta boshlanishlarni aynan ko‘chiring; ularni olib tashlamang yoki - belgisiga almashtirmang. Aslda raqamsiz bandlarga raqam to‘qimang. Raqamlarni aniqlab bo‘lmasa taxmin qilish o‘rniga qisqa xabar bering.
8. Muallif yoki sarlavha yo‘q bo‘lsa, JSON o‘rniga faqat yetishmayotgan ma’lumotni qisqa so‘rang: “Muallifning ism-familiyasini yozing.” yoki “Maqola sarlavhasini yozing.” Javobdan keyin davom eting. Universitet, fakultet yoki rahbar yo‘qligi uchun savol bermang: affiliation_lines: [] yoki scientific_supervisor: null ishlating.

NATIJA: Faqat quyidagi tuzilmadagi BITTA to‘liq JSON’ni bitta json kod blokida bering. Qo‘shimcha izoh, banner, PDF yoki “davomi” bo‘lmasin. Qator uzilishlarini \\n sifatida, qo‘shtirnoq va teskari qiya chiziqlarni to‘g‘ri JSON qochirishlari bilan yozing.
{
  "title": "Fayldagi maqola sarlavhasi",
  "authors": [{ "full_name": "Muallifning to‘liq ismi", "affiliation_lines": ["Universitet", "Fakultet", "Yo‘nalish", "Guruh yoki lavozim"] }],
  "scientific_supervisor": null,
  "abstract": "Annotatsiyaning qisqartirilmagan asl matni yoki null",
  "keywords": "Kalit so‘zlarning asl matni yoki null",
  "content_markdown": "Maqolaning to‘liq asosiy matni va adabiyotlarning oxirgi bandi"
}

Namuna ichidagi izohli qiymatlarni ma’lumot deb ko‘chirmang; yo‘q annotatsiya yoki keywords uchun JSON null ishlating. Ilmiy rahbar bor bo‘lsa scientific_supervisor: {"full_name":"...","affiliation_lines":["..."]} bo‘lsin.
YAKUNIY TEKSHIRUV: barcha ma’lumotlar manbaga mos, universitet/fakultet/guruh tushib qolmagan, ilmiy rahbar ixtiyoriy, annotatsiya qisqartirilmagan, asosiy matn va oxirgi adabiyotlar to‘liq, JSON sintaktik to‘g‘ri bo‘lsin.\n\n${ARTICLE_MEDIA_PROMPT}\nPDF UCHUN: abstract to‘liq saqlansin; banner yaratmang, faqat JSON bering.`;
