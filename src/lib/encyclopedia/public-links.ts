import "server-only";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/tokens";
import { rateLimit } from "@/lib/intake/rate-limit";
import { clientIpHash } from "@/lib/intake/http";
import { OrgError } from "./context";
import type { OnboardingDraft } from "./schemas";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export async function limitPublic(scope: string, limit: number): Promise<void> {
  const result = rateLimit(`enc-${scope}:${clientIpHash(await headers())}`, limit, 60_000);
  if (!result.ok) throw new OrgError(`Juda ko‘p urinish. ${result.retryAfterSeconds} soniyadan keyin qayta urinib ko‘ring.`);
}

export interface OnboardingLink { id: string; label: string; status: string; payload: OnboardingDraft; review_note: string | null; expires_at: string; files: { id: string; kind: string; file_name: string }[] }

/** Tashkilot vakili havolasi. Muddati o'tgan yoki bekor qilingan bo'lsa `null`. */
export async function resolveOnboarding(token: string): Promise<OnboardingLink | null> {
  if (!TOKEN.test(token)) return null;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("encyclopedia_onboarding_links").select("id, label, status, payload, review_note, expires_at, encyclopedia_files(id, kind, file_name, created_at)").eq("token_hash", hashToken(token)).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || ["revoked", "expired", "rejected"].includes(data.status as string)) return null;
  if (["active", "needs_info"].includes(data.status as string) && new Date(data.expires_at as string).getTime() < Date.now()) {
    if (data.status === "active") await db.from("encyclopedia_onboarding_links").update({ status: "expired" }).eq("id", data.id).eq("status", "active");
    return null;
  }
  const { encyclopedia_files: files, ...rest } = data;
  return { ...(rest as unknown as Omit<OnboardingLink, "files">), files: (files ?? []) as OnboardingLink["files"] };
}

export async function requireEditableOnboarding(token: string): Promise<OnboardingLink> {
  const link = await resolveOnboarding(token);
  if (!link) throw new OrgError("Havola yaroqsiz yoki muddati tugagan");
  if (!["active", "needs_info"].includes(link.status)) throw new OrgError("Anketa allaqachon yuborilgan");
  return link;
}

export interface InviteView { id: string; email: string; organization: string; role: string; accepted: boolean; selfRegister: boolean }

/**
 * Administrator taklifi. `selfRegister` — shu sahifada yangi akkaunt ochish
 * mumkinmi: FAQAT platforma super admini bergan taklifda. Aks holda tashkilot
 * egasi begona email bilan "tasdiqlangan" akkaunt ochib olishi mumkin edi.
 */
export async function resolveInvite(token: string): Promise<InviteView | null> {
  if (!TOKEN.test(token)) return null;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("encyclopedia_admin_invites").select("id, email, expires_at, revoked_at, accepted_at, created_by, encyclopedias(name, status), encyclopedia_roles(name)").eq("token_hash", hashToken(token)).maybeSingle();
  if (error) throw new Error(error.message);
  const enc = data?.encyclopedias as unknown as { name: string; status: string } | null;
  if (!data || !enc || data.revoked_at || enc.status === "archived" || (!data.accepted_at && new Date(data.expires_at as string).getTime() < Date.now())) return null;
  const { data: roles } = data.created_by ? await db.from("user_roles").select("roles(slug)").eq("user_id", data.created_by) : { data: [] };
  return {
    id: data.id as string, email: data.email as string, organization: enc.name, role: (data.encyclopedia_roles as unknown as { name: string } | null)?.name ?? "", accepted: Boolean(data.accepted_at),
    selfRegister: (roles ?? []).some((r) => (r.roles as unknown as { slug: string } | null)?.slug === "super_admin"),
  };
}
