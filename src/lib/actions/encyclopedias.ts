"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkPermission, type AdminContext } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logOrg, OrgError } from "@/lib/encyclopedia/context";
import { must, run, type ActionResult } from "@/lib/encyclopedia/result";
import { contactSchema, createEncyclopediaSchema, organizationSchema, slugSchema } from "@/lib/encyclopedia/schemas";
import { PLATFORM_ROOT_DOMAIN, PRIMARY_ENCYCLOPEDIA_ID, STATUS_TRANSITIONS, type EncyclopediaStatus } from "@/lib/encyclopedia/config";
import { CUSTOM_PALETTE, normalizeHex, normalizeTheme, STYLE_IDS, themeForStyle, DEFAULT_STYLE, type StyleId } from "@/lib/encyclopedia/theme";
import { publishOnboardingImage } from "@/lib/encyclopedia/storage";
import { refreshEncyclopediaSite } from "@/lib/encyclopedia/web-refresh";
import { adminBaseUrl } from "@/lib/encyclopedia/admin-url";
import { generateRawToken, hashToken } from "@/lib/tokens";

/**
 * PLATFORMA (super admin) AMALLARI. Hammasi `encyclopedias.manage` talab
 * qiladi, keyin service_role bilan bajariladi va tenant jurnaliga yoziladi.
 */
const uuid = z.string().uuid("Noto‘g‘ri identifikator");

async function platform(): Promise<{ ctx: AdminContext; db: ReturnType<typeof createSupabaseAdminClient> }> {
  const ctx = await checkPermission("encyclopedias.manage");
  if (!ctx) throw new OrgError("Bu amal faqat super admin uchun");
  return { ctx, db: createSupabaseAdminClient() };
}
const refresh = () => revalidatePath("/ensiklopediyalar", "layout");

async function tenant(db: ReturnType<typeof createSupabaseAdminClient>, id: string) {
  const row = must(await db.from("encyclopedias").select("id, slug, status, is_primary").eq("id", uuid.parse(id)).maybeSingle()) as { id: string; slug: string; status: EncyclopediaStatus; is_primary: boolean } | null;
  if (!row) throw new OrgError("Ensiklopediya topilmadi");
  if (row.is_primary || row.id === PRIMARY_ENCYCLOPEDIA_ID) throw new OrgError("Liderlar.uz asosiy ensiklopediyasi bu yerdan o‘zgartirilmaydi");
  return row;
}

/* ------------------------------- Yaratish va holat ------------------------------- */

export async function createEncyclopediaAction(input: unknown): Promise<ActionResult<{ id?: string; slug?: string }>> {
  return run(async () => {
    const { ctx, db } = await platform();
    const value = createEncyclopediaSchema.parse(input);
    const id = must(await createSupabaseAdminClient().rpc("encyclopedia_create", { p_payload: { ...value, branding: themeForStyle(DEFAULT_STYLE) }, p_actor: ctx.userId })) as string;
    refresh();
    return { id, slug: value.slug, message: "Ensiklopediya qoralama holatida yaratildi" };
  });
}

export async function updateEncyclopediaAction(id: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const row = await tenant(db, id);
    const { contact, internal_note, ...value } = organizationSchema.extend({
      slug: slugSchema, contact: contactSchema, internal_note: z.string().trim().max(4000).optional().default("").transform((v) => v || null),
    }).parse(input);
    must(await db.from("encyclopedias").update({ ...value, short_name: value.short_name ?? value.name.slice(0, 60) }).eq("id", row.id));
    must(await db.from("encyclopedia_private_details").upsert({
      encyclopedia_id: row.id, contact_name: contact.name, contact_position: contact.position, contact_email: contact.email, contact_phone: contact.phone,
      contact_telegram: contact.telegram, internal_note, updated_at: new Date().toISOString(),
    }));
    await logOrg(row.id, ctx.userId, "encyclopedia.update", "encyclopedia", row.id, row.slug !== value.slug ? { slug_from: row.slug, slug_to: value.slug } : {});
    refresh();
    refreshEncyclopediaSite(row);
    if (row.slug !== value.slug) refreshEncyclopediaSite({ id: row.id, slug: value.slug });
    return { message: "Ma’lumotlar saqlandi" };
  });
}

export async function setEncyclopediaStatusAction(id: string, status: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const row = await tenant(db, id);
    const next = z.enum(["draft", "pending_review", "active", "suspended", "archived"]).parse(status);
    if (!STATUS_TRANSITIONS[row.status].includes(next)) throw new OrgError("Bu holatga o‘tkazib bo‘lmaydi");
    const text = z.string().trim().max(1000).parse(reason);
    if (["suspended", "archived"].includes(next) && !text) throw new OrgError("Sababini yozing");
    must(await createSupabaseAdminClient().rpc("encyclopedia_set_status", { p_encyclopedia: row.id, p_status: next, p_reason: text, p_actor: ctx.userId }));
    const { data: domains } = await db.from("encyclopedia_domains").select("hostname").eq("encyclopedia_id", row.id).eq("status", "active");
    refresh();
    refreshEncyclopediaSite(row, (domains ?? []).map((d) => d.hostname as string));
    return { message: "Holat yangilandi" };
  });
}

/* ------------------------------- Tashkilot anketasi ------------------------------- */

export async function createOnboardingLinkAction(input: unknown): Promise<ActionResult<{ link?: string }>> {
  return run(async () => {
    const { ctx, db } = await platform();
    const value = z.object({ label: z.string().trim().min(2, "Tashkilot nomini yozing").max(160), days: z.coerce.number().int().min(1).max(30) }).parse(input);
    const token = generateRawToken();
    const row = must(await db.from("encyclopedia_onboarding_links").insert({
      label: value.label, token_hash: hashToken(token), token_prefix: hashToken(token).slice(0, 8), expires_at: new Date(Date.now() + value.days * 86400_000).toISOString(), created_by: ctx.userId,
    }).select("id").single())!;
    await logOrg(null, ctx.userId, "onboarding.create", "onboarding_link", row.id as string, { label: value.label, days: value.days });
    refresh();
    return { link: `${await adminBaseUrl()}/tashkilot-anketa/${token}`, message: "Havola tayyor" };
  });
}

/** Havola yo'qolgan yoki muddati tugagan: xuddi shu anketa, yangi kalit. */
export async function reissueOnboardingLinkAction(id: string): Promise<ActionResult<{ link?: string }>> {
  return run(async () => {
    const { ctx, db } = await platform();
    const token = generateRawToken();
    const updated = must(await db.from("encyclopedia_onboarding_links").update({
      token_hash: hashToken(token), token_prefix: hashToken(token).slice(0, 8), expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    }).eq("id", uuid.parse(id)).in("status", ["active", "needs_info"]).select("id"));
    if (!updated?.length) throw new OrgError("Bu anketaga yangi havola berib bo‘lmaydi");
    await logOrg(null, ctx.userId, "onboarding.create", "onboarding_link", id, { reissued: true });
    refresh();
    return { link: `${await adminBaseUrl()}/tashkilot-anketa/${token}`, message: "Yangi havola 7 kun amal qiladi, eskisi ishlamaydi" };
  });
}

export async function revokeOnboardingLinkAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const updated = must(await db.from("encyclopedia_onboarding_links").update({ status: "revoked" }).eq("id", uuid.parse(id)).in("status", ["active", "needs_info", "submitted"]).select("id"));
    if (!updated?.length) throw new OrgError("Havola allaqachon yopilgan");
    await logOrg(null, ctx.userId, "onboarding.revoke", "onboarding_link", id);
    refresh();
    return { message: "Havola bekor qilindi" };
  });
}

export async function returnOnboardingAction(id: string, decision: "needs_info" | "rejected", note: string): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const text = z.string().trim().min(5, "Izoh yozing").max(2000).parse(note);
    const status = z.enum(["needs_info", "rejected"]).parse(decision);
    const updated = must(await db.from("encyclopedia_onboarding_links").update({
      status, review_note: text, reviewed_by: ctx.userId, reviewed_at: new Date().toISOString(),
      ...(status === "needs_info" ? { expires_at: new Date(Date.now() + 14 * 86400_000).toISOString() } : {}),
    }).eq("id", uuid.parse(id)).eq("status", "submitted").select("id"));
    if (!updated?.length) throw new OrgError("Anketa hozir tekshiruvda emas");
    await logOrg(null, ctx.userId, status === "rejected" ? "onboarding.reject" : "onboarding.needs_info", "onboarding_link", id, { note: text });
    refresh();
    return { message: status === "rejected" ? "Anketa rad etildi" : "Qo‘shimcha ma’lumot so‘raldi. Vakil o‘sha havoladan davom etadi." };
  });
}

/**
 * Tekshirilgan anketadan ensiklopediya yaratadi — har doim `pending_review`.
 * Faollashtirish ALOHIDA qadam: bu yerda sayt ochilib qolmaydi.
 */
export async function approveOnboardingAction(id: string, input: unknown): Promise<ActionResult<{ id?: string }>> {
  return run(async () => {
    const { ctx, db } = await platform();
    const value = createEncyclopediaSchema.parse(input);
    const claimed = must(await db.from("encyclopedia_onboarding_links").update({ status: "approved", reviewed_by: ctx.userId, reviewed_at: new Date().toISOString() })
      .eq("id", uuid.parse(id)).eq("status", "submitted").select("id, payload"));
    if (!claimed?.length) throw new OrgError("Anketa hozir tekshiruvda emas");
    const brand = ((claimed[0].payload as Record<string, unknown>)?.brand ?? {}) as Record<string, string>;
    const style = (STYLE_IDS as readonly string[]).includes(brand.style) ? (brand.style as StyleId) : DEFAULT_STYLE;
    const base = themeForStyle(style);
    const primary = normalizeHex(brand.primary);
    const theme = primary ? { ...base, palette: CUSTOM_PALETTE, custom: { ...base.custom, primary, secondary: normalizeHex(brand.secondary) ?? base.custom.secondary, accent: normalizeHex(brand.accent) ?? base.custom.accent } } : base;
    let created: string;
    try {
      created = must(await createSupabaseAdminClient().rpc("encyclopedia_create", { p_payload: { ...value, status: "pending_review", branding: theme }, p_actor: ctx.userId })) as string;
    } catch (error) {
      await db.from("encyclopedia_onboarding_links").update({ status: "submitted" }).eq("id", id);
      throw error;
    }
    must(await db.from("encyclopedia_onboarding_links").update({ encyclopedia_id: created }).eq("id", id));
    const { data: files } = await db.from("encyclopedia_files").select("path, kind, file_name, mime_type").eq("onboarding_link_id", id).in("kind", ["logo", "banner"]).order("created_at", { ascending: false });
    const pick = (kind: string) => (files ?? []).find((f) => f.kind === kind) as { path: string; kind: string; file_name: string; mime_type: string } | undefined;
    const [logo, banner] = [pick("logo"), pick("banner")];
    const [logoUrl, bannerUrl] = await Promise.all([logo ? publishOnboardingImage(logo, created, ctx.userId) : null, banner ? publishOnboardingImage(banner, created, ctx.userId) : null]);
    if (logoUrl || bannerUrl) must(await db.from("encyclopedia_branding").update({ draft: normalizeTheme({ ...theme, identity: { ...theme.identity, logoUrl, bannerUrl } }) }).eq("encyclopedia_id", created));
    // Hujjatlar tenantga biriktiriladi, lekin yopiq bucketda qoladi.
    await db.from("encyclopedia_files").update({ encyclopedia_id: created }).eq("onboarding_link_id", id).eq("kind", "document");
    await logOrg(created, ctx.userId, "onboarding.approve", "onboarding_link", id);
    refresh();
    return { id: created, message: "Ensiklopediya yaratildi va “Tekshiruvda” holatida turibdi" };
  });
}

/* ------------------------------- Turlar, rollar, modullar ------------------------------- */

export async function saveTypeAction(input: unknown): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const value = z.object({
      slug: z.string().optional(), name: z.string().trim().min(2, "Tur nomini yozing").max(80), sort_order: z.coerce.number().int().min(1).max(9999), is_active: z.boolean(),
    }).parse(input);
    if (value.slug) {
      if (value.slug === "platform") throw new OrgError("Bu tur tizimniki");
      must(await db.from("encyclopedia_types").update({ name: value.name, sort_order: value.sort_order, is_active: value.is_active }).eq("slug", value.slug));
    } else {
      const slug = value.name.toLowerCase().replace(/[‘’'`]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^[_\d]+|_+$/g, "").slice(0, 40);
      if (slug.length < 2) throw new OrgError("Nomni lotin harflarida yozing");
      must(await db.from("encyclopedia_types").insert({ slug, name: value.name, sort_order: value.sort_order, is_active: value.is_active, created_by: ctx.userId }));
    }
    await logOrg(null, ctx.userId, "type.save", "encyclopedia_type", value.slug ?? value.name, { name: value.name, is_active: value.is_active });
    refresh();
    return { message: "Tashkilot turi saqlandi" };
  });
}

export async function setRolePermissionAction(role: string, permission: string, allowed: boolean): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    if (role === "owner") throw new OrgError("Ensiklopediya egasi har doim barcha ruxsatlarga ega");
    // Teng yoki yuqori darajani boshqarish baribir taqiqlangan, lekin bu ikkisi egalikdan tashqariga chiqmasin.
    if (allowed && permission === "admins.manage" && role !== "admin") throw new OrgError("Administratorlarni boshqarishni faqat “Ensiklopediya admini” roliga berish mumkin");
    const row = { role_slug: z.string().min(2).parse(role), permission_key: z.string().min(3).parse(permission) };
    if (allowed) must(await db.from("encyclopedia_role_permissions").upsert(row));
    else must(await db.from("encyclopedia_role_permissions").delete().match(row));
    await logOrg(null, ctx.userId, "role.permission", "encyclopedia_role", role, { permission, allowed });
    refresh();
    return { message: "Ruxsat yangilandi" };
  });
}

/** Modulni tashkilotga ochish yoki yopish. Yopilgan modulni tashkilot o'zi yoqa olmaydi. */
export async function grantModuleAction(id: string, moduleKey: string, granted: boolean): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const row = await tenant(db, id);
    const { data: registry } = await db.from("encyclopedia_module_registry").select("availability").eq("key", moduleKey).maybeSingle();
    if (!registry) throw new OrgError("Modul topilmadi");
    if (registry.availability === "locked" && granted) throw new OrgError("Bu modul hali hech kimga ochilmaydi");
    must(await db.from("encyclopedia_modules").update({ is_granted: granted, updated_by: ctx.userId }).eq("encyclopedia_id", row.id).eq("module_key", moduleKey));
    await logOrg(row.id, ctx.userId, "module.grant", "module", moduleKey, { granted });
    refresh();
    refreshEncyclopediaSite(row);
    return { message: granted ? "Modul tashkilotga ochildi" : "Modul tashkilotdan yopildi" };
  });
}

/* ------------------------------- Subdomen ------------------------------- */

export async function reserveSubdomainAction(id: string, label: string): Promise<ActionResult> {
  return run(async () => {
    const { ctx, db } = await platform();
    const row = await tenant(db, id);
    const hostname = `${slugSchema.parse(label)}.${PLATFORM_ROOT_DOMAIN}`;
    const { count } = await db.from("encyclopedia_domains").select("id", { count: "exact", head: true }).eq("hostname", hostname).neq("status", "disabled");
    if (count) throw new OrgError("Bu subdomen band");
    must(await db.from("encyclopedia_domains").insert({ encyclopedia_id: row.id, hostname, kind: "subdomain", created_by: ctx.userId }));
    await logOrg(row.id, ctx.userId, "domain.add", "domain", hostname, { kind: "subdomain" });
    refresh();
    revalidatePath(`/tashkilot/${row.slug}`, "layout");
    return { message: `${hostname} rezerv qilindi. DNS ulangandan keyin tekshiring.` };
  });
}
