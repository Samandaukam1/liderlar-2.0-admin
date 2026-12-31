import { PLATFORM_ROOT_DOMAIN } from "./config.ts";

/** Domen qoidalari — sof qism. DNS va HTTP so'rovlari `domain-service.ts` da. */

const HOSTNAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

export type HostnameCheck = { ok: true; hostname: string } | { ok: false; error: string };

/** "https://Yoshlar.Example.org/abc" -> "yoshlar.example.org". */
export function parseHostname(input: string): HostnameCheck {
  let host = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#]/)[0].replace(/\.$/, "");
  if (host.includes("@") || host.includes(":")) return { ok: false, error: "Faqat domen nomini yozing, masalan: ensiklopediya.example.uz" };
  try {
    host = new URL(`https://${host}`).hostname; // IDN -> punycode
  } catch {
    return { ok: false, error: "Domen nomi noto‘g‘ri" };
  }
  if (host.length > 253 || !HOSTNAME.test(host)) return { ok: false, error: "Domen nomi noto‘g‘ri" };
  return { ok: true, hostname: host };
}

export function checkCustomDomain(input: string): HostnameCheck {
  const parsed = parseHostname(input);
  if (!parsed.ok) return parsed;
  const { hostname } = parsed;
  if (hostname === PLATFORM_ROOT_DOMAIN || hostname.endsWith(`.${PLATFORM_ROOT_DOMAIN}`)) {
    return { ok: false, error: `${PLATFORM_ROOT_DOMAIN} subdomenini platforma administratori rezerv qiladi` };
  }
  if (/\.(vercel\.app|vercel\.com|supabase\.co|localhost|local|internal|test|example|invalid)$/.test(hostname)) {
    return { ok: false, error: "Bu domenni ulab bo‘lmaydi" };
  }
  return parsed;
}

export const VERIFICATION_PREFIX = "_liderlar";
export const verificationRecord = (hostname: string, token: string) => ({
  type: "TXT" as const, name: `${VERIFICATION_PREFIX}.${hostname}`, value: `liderlar-verify=${token}`,
});

/** Vercel standart nishonlari. Aniq qiymatni loyiha sozlamasi (env) almashtira oladi. */
export const DEFAULT_CNAME_TARGET = "cname.vercel-dns.com";
export const DEFAULT_APEX_A = "76.76.21.21";

export interface DnsRecord { type: "TXT" | "CNAME" | "A"; name: string; value: string; purpose: string }

/** Ikkinchi darajali domen (example.uz) CNAME qabul qilmaydi — A yozuvi kerak. */
export function isApex(hostname: string): boolean {
  const labels = hostname.split(".");
  return labels.length === 2 || (labels.length === 3 && /^(co|com|org|net|gov|edu|ac)$/.test(labels[1]) && labels[2].length === 2);
}

export function dnsInstructions(domain: { hostname: string; kind: string; verification_token: string }, cname = DEFAULT_CNAME_TARGET): DnsRecord[] {
  const routing: DnsRecord = isApex(domain.hostname)
    ? { type: "A", name: domain.hostname, value: DEFAULT_APEX_A, purpose: "Domenni saytga yo‘naltiradi" }
    : { type: "CNAME", name: domain.hostname, value: cname, purpose: "Domenni saytga yo‘naltiradi" };
  if (domain.kind === "subdomain") return [routing];
  return [{ ...verificationRecord(domain.hostname, domain.verification_token), purpose: "Domen sizniki ekanini tasdiqlaydi" }, routing];
}

export const txtMatches = (records: readonly (readonly string[])[], token: string) =>
  records.some((chunks) => chunks.join("").trim() === `liderlar-verify=${token}`);
