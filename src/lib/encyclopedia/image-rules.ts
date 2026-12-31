/** Tashkilot fayllari qoidalari — sof qism (brauzer ham o'qiydi). */
export const BRAND_IMAGE_KINDS = {
  logo: { label: "Logotip", width: 800, height: 400, fit: "inside", hint: "Shaffof fonli PNG, kengligi 400 px dan katta" },
  logo_dark: { label: "Qorong‘i fon uchun logotip", width: 800, height: 400, fit: "inside", hint: "Och rangli variant" },
  favicon: { label: "Favicon", width: 256, height: 256, fit: "cover", hint: "Kvadrat, kamida 128×128" },
  banner: { label: "Bosh banner", width: 2400, height: 1400, fit: "inside", hint: "Keng rasm, 1920×1080 tavsiya etiladi" },
  og_image: { label: "Ulashish rasmi (OG)", width: 1200, height: 630, fit: "cover", hint: "1200×630" },
  cover: { label: "Muqova", width: 1600, height: 1000, fit: "inside", hint: "Gorizontal rasm" },
} as const;
export type ImageKind = keyof typeof BRAND_IMAGE_KINDS;
export const isImageKind = (value: unknown): value is ImageKind => typeof value === "string" && Object.hasOwn(BRAND_IMAGE_KINDS, value);

/** Vercel funksiyasi 4.5 MB dan katta so'rovni qabul qilmaydi. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Fayl turi NOMI yoki brauzer aytgan MIME bilan emas, boshidagi baytlar bilan aniqlanadi. */
export function sniffType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" | null {
  const at = (offset: number, ...values: number[]) => values.every((v, i) => bytes[offset + i] === v);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  return null;
}
