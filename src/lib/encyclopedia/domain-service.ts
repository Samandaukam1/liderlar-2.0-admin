import "server-only";
import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { txtMatches, verificationRecord } from "./domains";

/**
 * DOMENNI TEKSHIRISH.
 *
 * Domen "faol" bo'lishi uchun IKKI narsa isbotlanadi:
 *   1. egalik — TXT yozuvi (liderlar.uz subdomenida kerak emas: zona o'zimizniki);
 *   2. yo'naltirish va SSL — https orqali AYNAN bizning sayt javob beradi.
 * Biri yetishmasa domen faollashmaydi va panelda sababi ko'rsatiladi.
 */
export interface DomainRow {
  id: string;
  encyclopedia_id: string;
  hostname: string;
  kind: string;
  status: string;
  is_primary: boolean;
  redirect_to_primary: boolean;
  verification_token: string;
  dns_verified_at: string | null;
  routing_verified_at: string | null;
  ssl_status: string;
  last_checked_at: string | null;
  last_error: string | null;
}

export interface DomainCheck { active: boolean; owned: boolean; routed: boolean; ssl: "pending" | "issued" | "failed"; error: string | null }

const TIMEOUT = 6000;
/** Ommaviy saytdagi tekshiruv manzili (liderlar-web: app/.well-known/liderlar-host). */
export const HOST_PROBE_PATH = "/.well-known/liderlar-host";

function resolver(): Resolver {
  const r = new Resolver({ timeout: 4000, tries: 2 });
  r.setServers(["1.1.1.1", "8.8.8.8"]);
  return r;
}

const PRIVATE_V4 = /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return !PRIVATE_V4.test(ip) && !ip.startsWith("22") && !/^2[3-5]\d\./.test(ip);
  return isIP(ip) === 6 && !/^(::1?$|f[cd]|fe[89ab]|ff|::ffff:)/i.test(ip);
}

async function hasTxt(domain: DomainRow): Promise<boolean> {
  try {
    return txtMatches(await resolver().resolveTxt(verificationRecord(domain.hostname, "").name), domain.verification_token);
  } catch {
    return false;
  }
}

async function probe(hostname: string): Promise<{ routed: boolean; ssl: DomainCheck["ssl"]; error: string | null }> {
  const r = resolver();
  const addresses = (await Promise.allSettled([r.resolve4(hostname), r.resolve6(hostname)])).flatMap((x) => (x.status === "fulfilled" ? x.value : []));
  if (addresses.length === 0) return { routed: false, ssl: "pending", error: "Domenning DNS yozuvi topilmadi. CNAME yoki A yozuvini qo‘shing." };
  // Ichki tarmoqqa ishora qilgan domenga so'rov yuborilmaydi.
  if (!addresses.every(isPublicAddress)) return { routed: false, ssl: "failed", error: "Domen ichki tarmoq manziliga yo‘naltirilgan." };
  try {
    const response = await fetch(`https://${hostname}${HOST_PROBE_PATH}`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
    const body = response.ok ? ((await response.json().catch(() => null)) as { app?: string; host?: string } | null) : null;
    if (body?.app === "liderlar-web" && body.host === hostname) return { routed: true, ssl: "issued", error: null };
    return { routed: false, ssl: "pending", error: "Domen boshqa saytga yo‘naltirilgan yoki hali Vercel loyihasiga qo‘shilmagan." };
  } catch (error) {
    const reason = error instanceof Error ? `${error.message} ${(error.cause as { code?: string } | undefined)?.code ?? ""}` : "";
    return /cert|ssl|tls|self.signed/i.test(reason)
      ? { routed: false, ssl: "failed", error: "SSL sertifikat hali chiqarilmagan yoki noto‘g‘ri." }
      : { routed: false, ssl: "pending", error: "Domen https orqali javob bermayapti." };
  }
}

/* ---------------- Vercel (ixtiyoriy: kalit bo'lmasa qo'lda ulanadi) ---------------- */

function vercelConfig() {
  const token = process.env.VERCEL_DOMAINS_TOKEN?.trim();
  const project = process.env.VERCEL_WEB_PROJECT_ID?.trim();
  return token && project ? { token, project, team: process.env.VERCEL_DOMAINS_TEAM_ID?.trim() } : null;
}
export const vercelAutomationEnabled = () => vercelConfig() !== null;

async function attachToVercel(hostname: string): Promise<string | null> {
  const config = vercelConfig();
  if (!config) return "Domen Vercel loyihasiga qo‘lda qo‘shilishi kerak (avtomatik ulash kaliti sozlanmagan).";
  const query = config.team ? `?teamId=${encodeURIComponent(config.team)}` : "";
  try {
    const response = await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(config.project)}/domains${query}`, {
      method: "POST", headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify({ name: hostname }), cache: "no-store", signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok || response.status === 409) return null;
    return `Vercel domenni qabul qilmadi (${response.status}).`;
  } catch {
    return "Vercel bilan bog‘lanib bo‘lmadi.";
  }
}

/** Tekshiradi va natijani saqlaydi. Faollashtirish FAQAT shu yerda. */
export async function checkDomain(domain: DomainRow): Promise<DomainCheck> {
  const owned = domain.kind === "subdomain" || (await hasTxt(domain));
  let result: DomainCheck;
  if (!owned) {
    result = { active: false, owned: false, routed: false, ssl: "pending", error: "TXT yozuvi topilmadi. DNS o‘zgarishi 5 daqiqadan bir necha soatgacha tarqaladi." };
  } else {
    const first = await probe(domain.hostname);
    const attachError = first.routed ? null : await attachToVercel(domain.hostname);
    result = { active: first.routed, owned, routed: first.routed, ssl: first.ssl, error: first.routed ? null : [first.error, attachError].filter(Boolean).join(" ") };
  }
  const now = new Date().toISOString();
  // Ishlab turgan domen bitta vaqtinchalik uzilish sabab o'chirilmaydi, lekin egalik yo'qolsa — o'chadi.
  const keepActive = domain.status === "active" && result.owned;
  const status = result.active || keepActive ? "active" : result.owned || !domain.dns_verified_at ? "pending" : "failed";
  const { error } = await createSupabaseAdminClient().from("encyclopedia_domains").update({
    status, dns_verified_at: result.owned ? domain.dns_verified_at ?? now : null, routing_verified_at: result.routed ? now : domain.routing_verified_at,
    ssl_status: result.ssl, last_checked_at: now, last_error: result.error, ...(status === "active" ? {} : { is_primary: false }),
  }).eq("id", domain.id);
  if (error) {
    if (error.code === "23505") return { ...result, active: false, error: "Bu domen boshqa ensiklopediyada faol." };
    throw new Error(error.message);
  }
  return { ...result, active: status === "active" };
}
