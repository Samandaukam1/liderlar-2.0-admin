import { z } from "zod";
import { isSafeLink, parseRichText, readRichImage } from "./rich-text.ts";

export const articleImageSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, "Rasm ID’si noto‘g‘ri."),
  alt: z.string().max(1000), caption: z.string().max(2000),
  url: z.string().max(2000).refine(value => !value || isSafeLink(value), "Rasm manzili https bo‘lsin.").optional(),
}).strict();
export const articleImagesSchema = z.array(articleImageSchema).max(20).optional();
export type ArticleImage = z.infer<typeof articleImageSchema>;
export interface MediaDocument { content_markdown: string; images?: ArticleImage[]; }

/** Optional metadata preserves old four-field JSON. Every new slot must match exactly once. */
export function mediaDocumentError(doc: MediaDocument, requireUploaded = false): string | null {
  const images = doc.images ?? [];
  const ids = new Set<string>();
  for (const image of images) {
    if (ids.has(image.id)) return `Rasm ID’si takrorlangan: ${image.id}.`;
    ids.add(image.id);
  }
  const placeholders = [...doc.content_markdown.matchAll(/^\s*\{\{image:([a-zA-Z0-9_-]{1,40})\}\}\s*$/gm)].map(match => match[1]!);
  if (new Set(placeholders).size !== placeholders.length) return "Bir rasm belgisi ikki marta kiritilgan. Har biriga alohida ID bering.";
  if (placeholders.some(id => !ids.has(id))) return "Rasm belgisi uchun images ro‘yxatida ma’lumot yo‘q.";
  if (images.some(image => !placeholders.includes(image.id))) return "images ro‘yxatidagi rasmning matnda joy belgisi yo‘q.";
  if (/\{\{image:/.test(doc.content_markdown.replace(/^\s*\{\{image:[a-zA-Z0-9_-]{1,40}\}\}\s*$/gm, ""))) return "Har bir {{image:1}} belgisi alohida qatorda bo‘lsin.";
  const embedded = parseRichText(doc.content_markdown).filter(block => block.type === "image" && block.url);
  if (embedded.length + images.length > 20) return "Maqolada ko‘pi bilan 20 ta rasm bo‘lsin.";
  if (requireUploaded && images.some(image => !image.url)) return "Maqola ichidagi barcha rasmlarni yuklang.";
  if (doc.content_markdown.split(/\r?\n/).some(line => line.trim().startsWith("::image ") && !readRichImage(line.trim()))) return "Saqlangan rasm belgisi noto‘g‘ri. JSON’ni tekshiring.";
  return null;
}

/** Compiles only standalone slots; never rewrites other article text, spacing or numbering. */
export function materializeMedia<T extends MediaDocument>(doc: T, requireUploaded = true): Omit<T, "images"> {
  const error = mediaDocumentError(doc, requireUploaded);
  if (error) throw new Error(error);
  const content = doc.content_markdown.replace(/^(\s*)\{\{image:([a-zA-Z0-9_-]{1,40})\}\}(\s*)$/gm, (match, before, id, after) => {
    const image = doc.images!.find(item => item.id === id)!;
    if (!image.url) return match;
    return `${before}::image ${JSON.stringify({ id: image.id, url: image.url, alt: image.alt, caption: image.caption })}${after}`;
  });
  if (content.length > 200_000) throw new Error("Rasmlar bilan maqola matni 200 000 belgidan oshdi.");
  const result = { ...doc, content_markdown: content };
  delete result.images;
  return result;
}

/** Reopen persisted images as editable slots, with existing URLs retained. */
export function editableMedia<T extends MediaDocument>(doc: T): T {
  const images: ArticleImage[] = []; const used = new Set<string>();
  const content = doc.content_markdown.replace(/^([ \t]*)::image ([^\r\n]+)([ \t]*)$/gm, (match, before, json, after) => {
    const image = readRichImage(`::image ${json}`);
    if (!image) return match;
    let id = image.id;
    while (used.has(id)) id = `${images.length + 1}_${id}`.slice(0,40);
    used.add(id); images.push({ id, url: image.url, alt: image.alt, caption: image.caption });
    return `${before}{{image:${id}}}${after}`;
  });
  return images.length ? { ...doc, content_markdown: content, images } : doc;
}

export const IMAGE_EXTRACTION_PROMPT = `ASL RASMLARNI AJRATISH v1 (oldingi zid talablardan ustun):
- Manba DOCX yoki PDF bo‘lishi mumkin. JSON tayyorlashda hujjat ichidagi asl rasm, foto, grafik va diagrammalarni ham ajrating. Ularni qayta chizmang, generatsiya qilmang, yozuv yoki qiymatlarini o‘zgartirmang.
- DOCX’dagi asl rasm fayllarini imkon bo‘lsa o‘z formatida ajrating. Sayt qabul qilmaydigan format bo‘lsa, asl ko‘rinishini saqlab PNG’ga texnik o‘giring. PDF’da rasmni alohida ajratish imkoni bo‘lmasa, tegishli joyini yuqori sifatda, chetlarini kesib yubormasdan PNG qilib oling; yonidagi maqola matnini qo‘shmang.
- Har fayl JSON’dagi images ID’si bilan aynan mos nomlansin: id "1" → image-1.png (yoki .jpg/.webp), id "2" → image-2.png. Fayldagi rasm tartibi, {{image:1}} joyi va images yozuvi bir-biriga mos bo‘lsin. Caption alohida JSON’da qoladi, rasm ustiga yangidan yozilmasin.
- Avval BITTA to‘liq JSON’ni bering, keyin undan ALOHIDA asl rasmlarni yuklab olinadigan fayllar sifatida biriktiring. Ko‘p bo‘lsa, mos nomlangan fayllarni bitta ZIP’da ham berish mumkin. JSON’ga base64, kompyuterdagi yo‘l yoki vaqtinchalik yuklab olish havolasini kiritmang. Yangi banner bu asl rasmlar ro‘yxatiga kirmaydi va ularning o‘rnini bosmaydi.
- Fayl ajratish vositasi mavjud bo‘lmasa yoki rasmni olishning iloji bo‘lmasa, mavjud bo‘lmagan faylni tayyor deb aytmang. JSON’dagi rasm joylarini saqlang va qisqa yozing: “Asl rasmlarni ajratib bo‘lmadi. Ularni alohida yuklang.”`;

export const ARTICLE_MEDIA_PROMPT = `JADVAL VA MAQOLA ICHIDAGI RASMLAR — MAJBURIY FORMAT (oldingi jadvalni matnga aylantirish yoki faqat 4 maydon qoidasidan ustun):
- DOCX’dagi jadvallarni o‘z joyida Markdown jadval qilib content_markdown ichiga kiriting. Har qator | bilan boshlansin/tugasin. Ustunlar qatori, keyin | --- | --- | ajratgich, keyin barcha ma’lumot qatorlari. Bo‘sh kataklar ham saqlansin. Katak ichidagi | belgisini \\| qilib qochiring. Qiymatlar, sarlavhalar, raqamlar va qator/ustun tartibini o‘zgartirmang. Manbada ustun sarlavhasi bo‘lmasa bo‘sh sarlavha kataklaridan foydalaning, yangi nom to‘qimang. Murakkab birlashtirilgan kataklarni ma’lumot yo‘qotmay to‘g‘ri to‘rtburchak qatorlarga ajrating; mavjud bo‘lmagan qiymatlarni takrorlamang yoki to‘qimang.
- Har bir ASL ichki rasm/diagramma/foto joyida alohida qatorda {{image:1}}, {{image:2}} kabi noyob belgi qoldiring. Banner bu ro‘yxatga kirmaydi. Rasmning o‘zini base64 yoki uydirma URL bilan bermang.
- JSON’ga ixtiyoriy images maydonini qo‘shing: [{"id":"1","alt":"Rasmning qisqa tavsifi","caption":"Asldagi rasm osti yozuvi"}]. caption aslda bo‘lmasa "" bo‘lsin; uni body’da takrorlamang. Rasmlar bo‘lmasa images: [] yoki eski JSON kabi bu maydonsiz bo‘lishi mumkin. Har ID matnda aynan bir marta uchrasin. Ko‘pi bilan 20 rasm. Admin rasmlarni keyin alohida yuklaydi.
- Rasm/diagramma ichidagi yozuv va sonlarni ko‘chirib qayta yasamang; asl rasm yuklanadi. Matnli jadvalni rasmga aylantirmang. Avtomatik raqamlangan adabiyotlar raqamlarini ham aynan saqlang.
- Faqat mavjud bo‘lim sarlavhalarini ##, kichik sarlavhalarni ### bilan belgilang.\n\n${IMAGE_EXTRACTION_PROMPT}`;

export const ONLINE_IMPORT_RULES = `ONLINE IMPORT QOIDALARI (oldingi zid talablardan ustun):
Online JSON’da summary eng ko‘pi 400 belgi: uzun annotatsiyani so‘ramasdan mazmunini saqlab qisqartiring. Muallif yo‘q bo‘lsa faqat “Muallifning ism-familiyasini yozing.” deb so‘rang. Avval to‘liq JSON tayyorlang, so‘ng alohida banner yarating.`;
