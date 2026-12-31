import "server-only";
import { getSiteUrl } from "@/lib/site-url";

/**
 * Tashkilot saytlari qayerda ochiladi. `ENCYCLOPEDIA_SITE_ORIGIN` faqat
 * mahalliy va preview muhitlar uchun; production'da liderlar.uz.
 */
export function encyclopediaSiteOrigin(): string {
  const raw = process.env.ENCYCLOPEDIA_SITE_ORIGIN?.trim();
  if (raw) {
    try { return new URL(raw).origin; } catch { /* noto'g'ri sozlama — standartga qaytamiz */ }
  }
  return getSiteUrl();
}

export const publicUrl = (org: { slug: string; host?: string | null }, path = "") =>
  org.host ? `https://${org.host}${path}` : `${encyclopediaSiteOrigin()}/e/${org.slug}${path}`;
export const joinUrl = (slug: string) => `${encyclopediaSiteOrigin()}/azolik/${slug}`;
export const previewUrl = (token: string) => `${encyclopediaSiteOrigin()}/ensiklopediya-korinish/${token}`;
