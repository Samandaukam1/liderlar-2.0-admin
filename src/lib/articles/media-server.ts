import "server-only";
import sharp from "sharp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { parseRichText } from "./rich-text";

/** Only committed candidate-gallery objects are accepted. No arbitrary URL fetch/redirects. */
export async function validateArticleImages(content: string, candidateId: string, actorId?: string, previous = "") {
  const db = createSupabaseAdminClient(), gallery = db.storage.from("candidate-gallery");
  const prefix = gallery.getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
  const old = new Set(parseRichText(previous).flatMap(block => block.type === "image" ? [block.url] : []));
  const images = parseRichText(content).filter(block => block.type === "image");
  if (images.length > 20) throw new Error("Maqolada ko‘pi bilan 20 ta rasm bo‘lsin.");
  for (const image of images) {
    if (!image.url) throw new Error("Maqola ichidagi barcha rasmlarni yuklang.");
    const path = image.url.startsWith(prefix) ? image.url.slice(prefix.length) : "";
    if (!path || gallery.getPublicUrl(path).data.publicUrl !== image.url || path.includes("..") || /[?#%]/.test(path)) throw new Error("Maqola rasmi manzili noto‘g‘ri. Rasmni panel orqali yuklang.");
    if (old.has(image.url)) continue;
    let query = db.from("candidate_media").select("id,size_bytes").eq("bucket", "candidate-gallery").eq("path", path).eq("candidate_id", candidateId).in("mime_type", ["image/png", "image/jpeg", "image/webp"]);
    if (actorId) query = query.eq("uploaded_by", actorId);
    const media = await query.maybeSingle();
    if (media.error || !media.data || Number(media.data.size_bytes) > 8 * 1024 * 1024) throw new Error("Maqola rasmi tasdiqlanmadi. Mos muallif uchun qayta yuklang.");
  }
}

export async function loadJournalImages(content: string, candidateId: string, savedContent = ""): Promise<Map<string, Uint8Array>> {
  await validateArticleImages(content, candidateId, undefined, savedContent);
  const gallery = createSupabaseAdminClient().storage.from("candidate-gallery"), prefix = gallery.getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
  const out = new Map<string, Uint8Array>(); let total = 0;
  for (const block of parseRichText(content)) {
    if (block.type !== "image" || out.has(block.url)) continue;
    const download = await gallery.download(block.url.slice(prefix.length));
    if (download.error || !download.data || download.data.size > 8 * 1024 * 1024) throw new Error("PDF uchun maqola rasmi o‘qilmadi.");
    total += download.data.size;
    if (total > 32 * 1024 * 1024) throw new Error("PDF rasmlari jami 32 MB dan oshdi. Rasmlarni kichraytiring.");
    const bytes = await sharp(Buffer.from(await download.data.arrayBuffer()), { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    out.set(block.url, bytes);
  }
  return out;
}
