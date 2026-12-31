import "server-only";
import sharp from "sharp";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { IMMUTABLE_OBJECT_CACHE_CONTROL } from "@/lib/upload-rules";
import { OrgError } from "./context";
import { BRAND_IMAGE_KINDS, MAX_UPLOAD_BYTES, sniffType, type ImageKind } from "./image-rules";

const ASSETS = "encyclopedia-assets";
const PRIVATE = "encyclopedia-private";
const month = () => new Date().toISOString().slice(0, 7);

/**
 * Rasm QAYTA KODLANADI: metama'lumot (GPS), yashirin yuk va SVG skript
 * o'tmaydi. Natija faqat piksellar.
 */
async function encode(bytes: Buffer, kind: ImageKind): Promise<{ data: Buffer; mime: string; ext: string }> {
  const rule = BRAND_IMAGE_KINDS[kind];
  try {
    const image = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" }).rotate()
      .resize({ width: rule.width, height: rule.height, fit: rule.fit, withoutEnlargement: rule.fit === "inside" });
    if (kind === "favicon") return { data: await image.png().toBuffer(), mime: "image/png", ext: "png" };
    if (kind === "og_image") return { data: await image.flatten({ background: "#ffffff" }).jpeg({ quality: 86 }).toBuffer(), mime: "image/jpeg", ext: "jpg" };
    return { data: await image.webp({ quality: kind.startsWith("logo") ? 92 : 82 }).toBuffer(), mime: "image/webp", ext: "webp" };
  } catch {
    throw new OrgError("Rasm o‘qilmadi. PNG, JPG yoki WEBP yuklang");
  }
}

async function readFile(file: File): Promise<Buffer> {
  if (file.size <= 0) throw new OrgError("Fayl bo‘sh");
  if (file.size > MAX_UPLOAD_BYTES) throw new OrgError("Fayl 4 MB dan oshmasin");
  return Buffer.from(await file.arrayBuffer());
}

interface Target { encyclopediaId?: string; onboardingLinkId?: string; uploadedBy?: string | null }

async function store(bucket: string, path: string, data: Buffer, mime: string, kind: string, fileName: string, target: Target): Promise<string> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage.from(bucket).upload(path, data, { contentType: mime, upsert: false, cacheControl: IMMUTABLE_OBJECT_CACHE_CONTROL });
  if (error) throw new Error(`Fayl saqlanmadi: ${error.message}`);
  const { data: row, error: rowError } = await admin.from("encyclopedia_files").insert({
    encyclopedia_id: target.encyclopediaId ?? null, onboarding_link_id: target.onboardingLinkId ?? null, uploaded_by: target.uploadedBy ?? null,
    kind, bucket, path, file_name: fileName.slice(0, 200), mime_type: mime, size_bytes: data.length,
  }).select("id").single();
  if (rowError) throw new Error(rowError.message);
  return row.id as string;
}

/** Panel uchun: ochiq bucket, yo'l doim o'z tashkilotining papkasida. */
export async function uploadOrgImage(encyclopediaId: string, kind: ImageKind, file: File, userId: string): Promise<{ url: string; id: string }> {
  const raw = await readFile(file);
  if (!sniffType(raw)?.startsWith("image/")) throw new OrgError("Faqat PNG, JPG yoki WEBP rasm yuklang");
  const encoded = await encode(raw, kind);
  const path = `${encyclopediaId}/${month()}/${crypto.randomUUID()}.${encoded.ext}`;
  const id = await store(ASSETS, path, encoded.data, encoded.mime, kind, file.name, { encyclopediaId, uploadedBy: userId });
  return { id, url: createSupabaseAdminClient().storage.from(ASSETS).getPublicUrl(path).data.publicUrl };
}

/** Vakil anketasi: tasdiqlanguncha hamma fayl YOPIQ bucketda turadi. */
export async function uploadOnboardingFile(linkId: string, kind: "logo" | "banner" | "document", file: File): Promise<{ id: string; fileName: string }> {
  const raw = await readFile(file);
  const type = sniffType(raw);
  if (!type || (kind !== "document" && type === "application/pdf")) throw new OrgError(kind === "document" ? "PDF, PNG, JPG yoki WEBP yuklang" : "Faqat rasm yuklang");
  const encoded = type === "application/pdf" ? { data: raw, mime: type, ext: "pdf" } : await encode(raw, kind === "logo" ? "logo" : "banner");
  const id = await store(PRIVATE, `onboarding/${linkId}/${crypto.randomUUID()}.${encoded.ext}`, encoded.data, encoded.mime, kind, file.name, { onboardingLinkId: linkId });
  return { id, fileName: file.name.slice(0, 200) };
}

export async function signPrivateFile(path: string, seconds = 900): Promise<string | null> {
  const { data } = await createSupabaseAdminClient().storage.from(PRIVATE).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

/** Tasdiqlangan anketaning logo/banneri ochiq bucketga ko'chadi. */
export async function publishOnboardingImage(row: { path: string; kind: string; file_name: string; mime_type: string }, encyclopediaId: string, actor: string): Promise<string | null> {
  const { data } = await createSupabaseAdminClient().storage.from(PRIVATE).download(row.path);
  if (!data) return null;
  const path = `${encyclopediaId}/${month()}/${crypto.randomUUID()}.${row.path.split(".").pop()}`;
  await store(ASSETS, path, Buffer.from(await data.arrayBuffer()), row.mime_type, row.kind, row.file_name, { encyclopediaId, uploadedBy: actor });
  return createSupabaseAdminClient().storage.from(ASSETS).getPublicUrl(path).data.publicUrl;
}
