import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { EncyclopediaStatus } from "./config";
import { safeAssetUrl } from "./theme";

/**
 * TASHKILOT PANELI KONTEKSTI.
 *
 * Tenant va ruxsatlar bazadan, JORIY SESSIYA bilan olinadi
 * (`encyclopedia_my_access`). URL dagi slug faqat so'rov: baza ruxsat
 * bermagan tashkilot uchun javob bo'sh keladi. Panelning barcha o'qish va
 * yozishlari `ctx.db` (foydalanuvchi JWT si) orqali ketadi, ya'ni server
 * action'dagi tekshiruv unutilsa ham RLS ikkinchi devor bo'lib qoladi.
 */
export interface OrgAccess {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  status: EncyclopediaStatus;
  status_reason: string | null;
  type_name: string;
  logo_url: string | null;
  host: string | null;
  admin_id: string | null;
  role: string | null;
  role_name: string | null;
  role_rank: number;
  platform: boolean;
  permissions: string[];
  modules: Record<string, string>;
}

export interface OrgContext {
  userId: string;
  email: string;
  db: SupabaseClient;
  org: OrgAccess;
  can: (permission: string) => boolean;
  moduleOn: (key: string) => boolean;
}

export const getPanelUser = cache(async () => {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return { db: db as unknown as SupabaseClient, user: data.user };
});

export const getOrgContext = cache(async (slug: string): Promise<OrgContext | null> => {
  const { db, user } = await getPanelUser();
  if (!user) return null;
  const { data, error } = await db.rpc("encyclopedia_my_access", { p_slug: slug });
  if (error) throw new Error(`Tashkilot paneli ochilmadi: ${error.message}`);
  if (!data) return null;
  const org = { ...(data as OrgAccess), logo_url: safeAssetUrl((data as OrgAccess).logo_url) };
  return {
    userId: user.id,
    email: user.email ?? "",
    db,
    org,
    can: (permission) => org.permissions.includes(permission),
    moduleOn: (key) => org.modules[key] === "enabled",
  };
});

/** Sahifalar uchun: ruxsat bo'lmasa yo'naltiradi. */
export async function requireOrg(slug: string, permission = "dashboard.view", module?: string): Promise<OrgContext> {
  const ctx = await getOrgContext(slug);
  if (!ctx) redirect("/tashkilot");
  if (!ctx.can(permission) || (module && !ctx.moduleOn(module))) redirect(`/tashkilot/${ctx.org.slug}/ruxsat-yoq`);
  return ctx;
}

export class OrgError extends Error {
  override name = "OrgError";
}

/** Server action va API uchun: redirect emas, xato. */
export async function assertOrg(slug: string, permission: string, module?: string): Promise<OrgContext> {
  const ctx = await getOrgContext(slug);
  if (!ctx) throw new OrgError("Sessiya tugagan yoki bu tashkilotga ruxsatingiz yo‘q");
  if (!ctx.can(permission)) throw new OrgError(ctx.org.status === "suspended" ? "Ensiklopediya to‘xtatilgan: faqat ko‘rish mumkin" : "Bu amal uchun ruxsatingiz yo‘q");
  if (module && !ctx.moduleOn(module)) throw new OrgError("Bu modul o‘chirilgan");
  return ctx;
}

export interface MyPanel { slug: string; name: string; status: EncyclopediaStatus; role: string }

export async function listMyPanels(): Promise<MyPanel[]> {
  const { db, user } = await getPanelUser();
  if (!user) return [];
  const { data } = await db.from("encyclopedia_admins").select("encyclopedias(slug, name, status), encyclopedia_roles(name)").eq("user_id", user.id).eq("status", "active").limit(200);
  return (data ?? []).flatMap((row) => {
    const enc = row.encyclopedias as unknown as { slug: string; name: string; status: EncyclopediaStatus } | null;
    return enc ? [{ ...enc, role: (row.encyclopedia_roles as unknown as { name: string } | null)?.name ?? "" }] : [];
  });
}

/** Foydalanuvchi qaysidir tashkilotning faol adminimi (platforma roli bo'lmagan holatda). */
export async function isOrgAdmin(userId: string): Promise<boolean> {
  const { data } = await createSupabaseAdminClient().from("encyclopedia_admins").select("id").eq("user_id", userId).eq("status", "active").limit(1);
  return Boolean(data?.length);
}

/** Tenant jurnali. Yozish faqat service_role orqali: tashkilot admini jurnalni soxtalashtira olmaydi. */
export async function logOrg(encyclopediaId: string | null, actor: string | null, action: string, entityType: string, entityId?: string | null, details: Record<string, unknown> = {}): Promise<void> {
  const { error } = await createSupabaseAdminClient().rpc("encyclopedia_log", {
    p_encyclopedia: encyclopediaId, p_actor: actor, p_action: action, p_entity_type: entityType, p_entity_id: entityId ?? null, p_details: details,
  });
  if (error) console.error("[encyclopedia] audit yozilmadi:", action, error.message);
}
