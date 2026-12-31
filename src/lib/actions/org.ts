"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertOrg, logOrg, OrgError, type OrgContext } from "@/lib/encyclopedia/context";
import { must, run, type ActionResult } from "@/lib/encyclopedia/result";
import {
  applicationLinkSchema, articleSchema, eventSchema, memberSchema, settingsSchema,
} from "@/lib/encyclopedia/schemas";
import { normalizeTheme } from "@/lib/encyclopedia/theme";
import { refreshEncyclopediaSite } from "@/lib/encyclopedia/web-refresh";
import { checkCustomDomain } from "@/lib/encyclopedia/domains";
import { checkDomain, type DomainRow } from "@/lib/encyclopedia/domain-service";
import { createOrgIntakeLink, ensureApplicationCandidate, reissueOrgIntakeLink, reopenOrgIntake } from "@/lib/encyclopedia/intake-bridge";
import { previewUrl } from "@/lib/encyclopedia/site";
import { buildIntakeBaseUrl } from "@/lib/intake/intake-base-url";
import { getTelegramSettings } from "@/lib/post-studio/telegram";
import { generateRawToken, hashToken } from "@/lib/tokens";
import { slugify } from "@/lib/utils";
import { parseTashkentDateTime } from "@/lib/tashkent-day";
import { adminBaseUrl } from "@/lib/encyclopedia/admin-url";

/**
 * TASHKILOT PANELI AMALLARI.
 *
 * Har amal `assertOrg(slug, ruxsat, modul)` bilan boshlanadi va yozishni
 * `ctx.db` (foydalanuvchi JWT si, RLS) orqali bajaradi. service_role faqat
 * jurnal, domen holati va bir martalik kalitlar uchun — tenant va ruxsat
 * tekshirilgandan KEYIN, `ctx.org.id` bilan.
 */

const uuid = z.string().uuid("Noto‘g‘ri identifikator");
const longText = z.string().trim().max(2000);

function refresh(ctx: OrgContext, site = false) {
  revalidatePath(`/tashkilot/${ctx.org.slug}`, "layout");
  if (site) refreshEncyclopediaSite(ctx.org, ctx.org.host ? [ctx.org.host] : []);
}

/** RLS rad etgan UPDATE xato bermaydi, 0 qator qaytaradi — buni xatoga aylantiramiz. */
function touched(result: { data: { id?: string }[] | null; error: { message: string; code?: string } | null }): void {
  if (!must(result)?.length) throw new OrgError("Yozuv topilmadi yoki uni o‘zgartirishga ruxsat yo‘q");
}

/* --------------------------------- Sozlamalar --------------------------------- */

export async function saveSettingsAction(slug: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "settings.manage");
    const value = settingsSchema.parse(input);
    touched(await ctx.db.from("encyclopedias").update(value).eq("id", ctx.org.id).select("id"));
    await logOrg(ctx.org.id, ctx.userId, "encyclopedia.update", "encyclopedia", ctx.org.id, { fields: Object.keys(value) });
    refresh(ctx, true);
    return { message: "Ma’lumotlar saqlandi" };
  });
}

/* --------------------------------- A'zolar --------------------------------- */

export async function saveMemberAction(slug: string, membershipId: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "members.manage");
    const value = memberSchema.parse(input);
    touched(await ctx.db.from("encyclopedia_memberships").update(value).eq("id", uuid.parse(membershipId)).eq("encyclopedia_id", ctx.org.id).select("id"));
    await logOrg(ctx.org.id, ctx.userId, "membership.update", "membership", membershipId);
    refresh(ctx, true);
    return { message: "A’zo ma’lumotlari saqlandi" };
  });
}

export async function setMembershipAction(slug: string, membershipId: string, status: string, publish: boolean, reason: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "members.publish");
    const target = z.enum(["pending", "approved", "rejected", "suspended", "former_member"]).parse(status);
    await ownRow(ctx, "encyclopedia_memberships", membershipId);
    must(await ctx.db.rpc("encyclopedia_set_membership", { p_membership: membershipId, p_status: target, p_publish: publish && target === "approved", p_reason: longText.max(1000).parse(reason) }));
    refresh(ctx, true);
    return { message: "A’zolik holati yangilandi" };
  });
}

/** Yozuv aynan shu tashkilotniki ekanini RLS orqali tasdiqlaydi (RPC id bo'yicha ishlagani uchun). */
async function ownRow(ctx: OrgContext, table: string, id: string): Promise<void> {
  const row = must(await ctx.db.from(table).select("id").eq("id", uuid.parse(id)).eq("encyclopedia_id", ctx.org.id).maybeSingle());
  if (!row) throw new OrgError("Yozuv topilmadi");
}

/** Sertifikat va ball formalari uchun a'zo qidirish. */
export async function searchMembersAction(slug: string, query: string): Promise<ActionResult<{ items?: { id: string; name: string; meta: string }[] }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "members.view");
    const rows = must(await ctx.db.rpc("encyclopedia_members_page", { p_encyclopedia: ctx.org.id, p_query: z.string().max(80).parse(query), p_status: "approved", p_sort: "name", p_limit: 12, p_offset: 0 })) as { id: string; full_name: string | null; faculty: string | null; position_title: string | null }[];
    return { items: rows.map((r) => ({ id: r.id, name: r.full_name ?? "Ism yo‘q", meta: [r.position_title, r.faculty].filter(Boolean).join(", ") })) };
  });
}

/* --------------------------------- Arizalar --------------------------------- */

export async function createApplicationLinkAction(slug: string, input: unknown): Promise<ActionResult<{ link?: string; expiresAt?: string }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "applications.link", "applications");
    if (ctx.org.status !== "active") throw new OrgError("Havola yaratish uchun ensiklopediya faol bo‘lishi kerak");
    const { full_name, gender, ...details } = applicationLinkSchema.parse(input);
    const created = await createOrgIntakeLink({
      encyclopediaId: ctx.org.id, fullName: full_name, gender, source: "panel_link", actorId: ctx.userId, baseUrl: await buildIntakeBaseUrl(), details,
    });
    if (!created.ok) throw new OrgError(created.error);
    refresh(ctx);
    return { link: created.link, expiresAt: created.expiresAt, message: "Havola tayyor" };
  });
}

export async function reissueApplicationLinkAction(slug: string, applicationId: string): Promise<ActionResult<{ link?: string; expiresAt?: string }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "applications.link", "applications");
    const result = await reissueOrgIntakeLink(ctx.org.id, uuid.parse(applicationId), ctx.userId, await buildIntakeBaseUrl());
    if (!result.ok) throw new OrgError(result.error);
    refresh(ctx);
    return { link: result.link, expiresAt: result.expiresAt, message: "Yangi havola tayyor, eskisi bekor qilindi" };
  });
}

export async function reviewApplicationAction(slug: string, applicationId: string, decision: string, note: string, publish: boolean): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "applications.review", "applications");
    const verdict = z.enum(["approved", "rejected", "needs_info"]).parse(decision);
    const text = longText.parse(note);
    if (verdict !== "approved" && !text) throw new OrgError(verdict === "rejected" ? "Rad etish sababini yozing" : "Qanday ma’lumot kerakligini yozing");
    if (publish && !ctx.can("members.publish")) throw new OrgError("Nashr qilish uchun ruxsatingiz yo‘q");
    await ownRow(ctx, "encyclopedia_applications", applicationId);
    if (verdict === "approved") await ensureApplicationCandidate(ctx.org.id, applicationId, ctx.userId);
    const result = must(await ctx.db.rpc("encyclopedia_review_application", { p_application: applicationId, p_decision: verdict, p_note: text, p_publish: publish })) as { already?: boolean };
    if (verdict === "needs_info") await reopenOrgIntake(ctx.org.id, applicationId, text);
    refresh(ctx, verdict === "approved");
    return { message: result.already ? "Bu ariza avval tasdiqlangan" : { approved: "Ariza tasdiqlandi, a’zolik ochildi", rejected: "Ariza rad etildi", needs_info: "Qo‘shimcha ma’lumot so‘raldi" }[verdict] };
  });
}

/* --------------------------------- Maqolalar --------------------------------- */

export async function saveArticleAction(slug: string, articleId: string | null, input: unknown): Promise<ActionResult<{ id?: string }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "articles.manage", "articles");
    const { slug: rawSlug, ...value } = articleSchema.parse(input);
    if (value.status === "published" && !ctx.can("articles.publish")) throw new OrgError("Maqolani nashr qilish uchun ruxsatingiz yo‘q");
    if (value.status === "published" && value.content.trim().length < 50) throw new OrgError("Nashr uchun maqola matni kamida 50 belgi bo‘lsin");
    const base = slugify(rawSlug || value.title).slice(0, 100).replace(/^-+|-+$/g, "") || "maqola";
    const articleSlug = base.length < 2 ? `${base}-maqola` : base;
    if (articleId) {
      touched(await ctx.db.from("encyclopedia_articles").update({ ...value, slug: articleSlug }).eq("id", uuid.parse(articleId)).eq("encyclopedia_id", ctx.org.id).select("id"));
    } else {
      const insert = (s: string) => ctx.db.from("encyclopedia_articles").insert({ ...value, slug: s, encyclopedia_id: ctx.org.id, created_by: ctx.userId }).select("id").single();
      let created = await insert(articleSlug);
      if (created.error?.code === "23505") created = await insert(`${articleSlug}-${crypto.randomUUID().slice(0, 5)}`);
      articleId = must(created)!.id as string;
    }
    await logOrg(ctx.org.id, ctx.userId, "article.update", "article", articleId, { status: value.status, title: value.title });
    refresh(ctx, true);
    return { id: articleId, message: value.status === "published" ? "Maqola nashr qilindi" : "Maqola saqlandi" };
  });
}

/* --------------------------------- Tadbirlar --------------------------------- */

export async function saveEventAction(slug: string, eventId: string | null, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "events.manage", "events");
    const value = eventSchema.parse(input);
    const starts = parseTashkentDateTime(value.starts_at);
    const ends = value.ends_at ? parseTashkentDateTime(value.ends_at) : null;
    if (!starts || (value.ends_at && !ends)) throw new OrgError("Sana va vaqt noto‘g‘ri");
    if (ends && new Date(ends) < new Date(starts)) throw new OrgError("Tugash vaqti boshlanishidan oldin bo‘lmasin");
    const row = { ...value, starts_at: starts, ends_at: ends };
    if (eventId) touched(await ctx.db.from("encyclopedia_events").update(row).eq("id", uuid.parse(eventId)).eq("encyclopedia_id", ctx.org.id).select("id"));
    else must(await ctx.db.from("encyclopedia_events").insert({ ...row, encyclopedia_id: ctx.org.id, created_by: ctx.userId }).select("id").single());
    await logOrg(ctx.org.id, ctx.userId, eventId ? "event.update" : "event.create", "event", eventId, { status: value.status, title: value.title });
    refresh(ctx, true);
    return { message: "Tadbir saqlandi" };
  });
}

/* ----------------------------- Sertifikat va ball ----------------------------- */

const certificateSchema = z.object({
  membership_id: uuid, title: z.string().trim().min(3, "Sertifikat nomini yozing").max(200), description: z.string().trim().max(1000).transform((v) => v || null),
  issued_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Sanani tanlang"),
});

export async function issueCertificateAction(slug: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "certificates.manage", "certificates");
    const value = certificateSchema.parse(input);
    const row = must(await ctx.db.from("encyclopedia_certificates").insert({ ...value, encyclopedia_id: ctx.org.id, created_by: ctx.userId }).select("id, code").single())!;
    await logOrg(ctx.org.id, ctx.userId, "certificate.issue", "certificate", row.id as string, { code: row.code });
    refresh(ctx, true);
    return { message: `Sertifikat berildi. Kod: ${row.code}` };
  });
}

export async function revokeCertificateAction(slug: string, id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "certificates.manage", "certificates");
    const text = z.string().trim().min(3, "Bekor qilish sababini yozing").max(500).parse(reason);
    touched(await ctx.db.from("encyclopedia_certificates").update({ status: "revoked", revoked_reason: text }).eq("id", uuid.parse(id)).eq("encyclopedia_id", ctx.org.id).select("id"));
    await logOrg(ctx.org.id, ctx.userId, "certificate.revoke", "certificate", id, { reason: text });
    refresh(ctx, true);
    return { message: "Sertifikat bekor qilindi" };
  });
}

export async function addPointsAction(slug: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "rankings.manage", "rankings");
    const value = z.object({
      membership_id: uuid, points: z.coerce.number().int("Ball butun son bo‘lsin").min(-10000).max(10000).refine((v) => v !== 0, "Ball 0 bo‘lmasin"),
      reason: z.string().trim().min(3, "Sababini yozing").max(300),
    }).parse(input);
    must(await ctx.db.from("encyclopedia_point_entries").insert({ ...value, encyclopedia_id: ctx.org.id, created_by: ctx.userId }).select("id").single());
    await logOrg(ctx.org.id, ctx.userId, "points.add", "membership", value.membership_id, { points: value.points, reason: value.reason });
    refresh(ctx, true);
    return { message: `${value.points > 0 ? "+" : ""}${value.points} ball yozildi` };
  });
}

/* --------------------------------- Brendlash --------------------------------- */

export async function saveBrandingDraftAction(slug: string, config: unknown): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "branding.manage");
    const draft = normalizeTheme(config);
    const { data, error } = await ctx.db.from("encyclopedia_branding").update({ draft, draft_updated_at: new Date().toISOString(), draft_updated_by: ctx.userId }).eq("encyclopedia_id", ctx.org.id).select("encyclopedia_id");
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    if (!data?.length) throw new OrgError("Qoralama saqlanmadi: ruxsat yo‘q");
    await logOrg(ctx.org.id, ctx.userId, "branding.draft", "branding", null, { style: draft.style, palette: draft.palette });
    return { message: "Qoralama saqlandi" };
  });
}

export async function publishBrandingAction(slug: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "branding.publish");
    const version = must(await ctx.db.rpc("encyclopedia_publish_branding", { p_encyclopedia: ctx.org.id })) as number;
    refresh(ctx, true);
    return { message: `Nashr qilindi (${version}-versiya)` };
  });
}

export async function restoreBrandingAction(slug: string, version: number): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "branding.publish");
    const next = must(await ctx.db.rpc("encyclopedia_restore_branding", { p_encyclopedia: ctx.org.id, p_version: z.number().int().positive().parse(version) })) as number;
    refresh(ctx, true);
    return { message: `${version}-versiya ${next}-versiya sifatida tiklandi` };
  });
}

/** Qoralamani oxirgi nashrga qaytaradi. Nashr va tarix o'zgarmaydi. */
export async function resetBrandingAction(slug: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "branding.manage");
    const row = must(await ctx.db.from("encyclopedia_branding").select("published").eq("encyclopedia_id", ctx.org.id).single())!;
    must(await ctx.db.from("encyclopedia_branding").update({ draft: normalizeTheme(row.published ?? {}), draft_updated_at: new Date().toISOString(), draft_updated_by: ctx.userId }).eq("encyclopedia_id", ctx.org.id).select("encyclopedia_id"));
    await logOrg(ctx.org.id, ctx.userId, "branding.reset", "branding");
    refresh(ctx);
    return { message: "Qoralama nashrdagi holatga qaytarildi" };
  });
}

/** Jonli ko'rish uchun 2 soatlik kalit. Sayt qoralamani faqat shu kalit bilan ochadi. */
export async function createPreviewAction(slug: string): Promise<ActionResult<{ url?: string }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "branding.view");
    const token = generateRawToken();
    const admin = createSupabaseAdminClient();
    await admin.from("encyclopedia_preview_tokens").delete().lt("expires_at", new Date().toISOString());
    must(await admin.from("encyclopedia_preview_tokens").insert({ token_hash: hashToken(token), encyclopedia_id: ctx.org.id, created_by: ctx.userId, expires_at: new Date(Date.now() + 2 * 3600_000).toISOString() }));
    return { url: previewUrl(token) };
  });
}

/* --------------------------------- Modullar --------------------------------- */

export async function setModuleAction(slug: string, moduleKey: string, state: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "modules.manage");
    must(await ctx.db.rpc("encyclopedia_set_module", {
      p_encyclopedia: ctx.org.id, p_module: z.string().regex(/^[a-z][a-z0-9_]+$/).parse(moduleKey), p_state: z.enum(["enabled", "disabled", "coming_soon"]).parse(state),
    }));
    refresh(ctx, true);
    return { message: "Modul holati yangilandi" };
  });
}

/* --------------------------------- Administratorlar --------------------------------- */

export async function inviteOrgAdminAction(slug: string, input: unknown): Promise<ActionResult<{ link?: string }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "admins.manage");
    const value = z.object({ email: z.string().trim().toLowerCase().email("Email noto‘g‘ri"), role: z.string().regex(/^[a-z][a-z0-9_]+$/, "Rolni tanlang") }).parse(input);
    const token = generateRawToken();
    must(await ctx.db.rpc("encyclopedia_invite_admin", { p_encyclopedia: ctx.org.id, p_email: value.email, p_role: value.role, p_token_hash: hashToken(token), p_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString() }));
    refresh(ctx);
    return { link: `${await adminBaseUrl()}/taklif/${token}`, message: "Taklif havolasi tayyor" };
  });
}

export async function revokeInviteAction(slug: string, inviteId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "admins.manage");
    await ownRow(ctx, "encyclopedia_admin_invites", inviteId);
    must(await ctx.db.rpc("encyclopedia_revoke_invite", { p_invite: inviteId }));
    refresh(ctx);
    return { message: "Taklif bekor qilindi" };
  });
}

export async function updateOrgAdminAction(slug: string, adminId: string, role: string, status: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "admins.manage");
    await ownRow(ctx, "encyclopedia_admins", adminId);
    must(await ctx.db.rpc("encyclopedia_update_admin", { p_admin: adminId, p_role: role, p_status: z.enum(["active", "disabled"]).parse(status) }));
    refresh(ctx);
    return { message: "Administrator yangilandi" };
  });
}

/** O'z Telegram akkauntini ulash: 15 daqiqalik bir martalik havola. */
export async function createTelegramLinkAction(slug: string): Promise<ActionResult<{ link?: string }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "dashboard.view");
    if (!ctx.org.admin_id) throw new OrgError("Telegram faqat tashkilot administratori uchun ulanadi");
    const token = generateRawToken();
    must(await createSupabaseAdminClient().from("encyclopedia_telegram_links").insert({ token_hash: hashToken(token), admin_id: ctx.org.admin_id, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() }));
    const { username } = await getTelegramSettings();
    return { link: `https://t.me/${username.replace(/^@/, "")}?start=org_${token}` };
  });
}

/* --------------------------------- Domenlar --------------------------------- */

const DOMAIN_COLUMNS = "id, encyclopedia_id, hostname, kind, status, is_primary, redirect_to_primary, verification_token, dns_verified_at, routing_verified_at, ssl_status, last_checked_at, last_error";

async function ownDomain(ctx: OrgContext, id: string): Promise<DomainRow> {
  const row = must(await ctx.db.from("encyclopedia_domains").select(DOMAIN_COLUMNS).eq("id", uuid.parse(id)).eq("encyclopedia_id", ctx.org.id).maybeSingle());
  if (!row) throw new OrgError("Domen topilmadi");
  return row as DomainRow;
}

export async function addDomainAction(slug: string, hostname: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "domains.manage");
    const check = checkCustomDomain(hostname);
    if (!check.ok) throw new OrgError(check.error);
    const { count } = await ctx.db.from("encyclopedia_domains").select("id", { count: "exact", head: true }).eq("encyclopedia_id", ctx.org.id);
    if ((count ?? 0) >= 10) throw new OrgError("Bitta tashkilotga 10 tadan ortiq domen qo‘shib bo‘lmaydi");
    must(await ctx.db.from("encyclopedia_domains").insert({ encyclopedia_id: ctx.org.id, hostname: check.hostname, kind: "custom", created_by: ctx.userId }));
    await logOrg(ctx.org.id, ctx.userId, "domain.add", "domain", check.hostname);
    refresh(ctx);
    return { message: "Domen qo‘shildi. Endi DNS yozuvlarini kiriting va tekshiring." };
  });
}

export async function verifyDomainAction(slug: string, domainId: string): Promise<ActionResult<{ active?: boolean }>> {
  return run(async () => {
    const ctx = await assertOrg(slug, "domains.manage");
    const domain = await ownDomain(ctx, domainId);
    if (domain.last_checked_at && Date.now() - new Date(domain.last_checked_at).getTime() < 10_000) throw new OrgError("Hozirgina tekshirildi. 10 soniyadan keyin qayta urinib ko‘ring.");
    const result = await checkDomain(domain);
    await logOrg(ctx.org.id, ctx.userId, "domain.verify", "domain", domain.hostname, { active: result.active, owned: result.owned, routed: result.routed });
    revalidatePath(`/tashkilot/${ctx.org.slug}`, "layout");
    refreshEncyclopediaSite(ctx.org, [domain.hostname]);
    if (!result.active) throw new OrgError(result.error ?? "Domen hali tayyor emas");
    return { active: true, message: result.error ? `Domen faol. Ogohlantirish: ${result.error}` : "Domen tasdiqlandi va faol" };
  });
}

export async function updateDomainAction(slug: string, domainId: string, change: "primary" | "redirect" | "no_redirect" | "disable"): Promise<ActionResult> {
  return run(async () => {
    const ctx = await assertOrg(slug, "domains.manage");
    const domain = await ownDomain(ctx, domainId);
    const admin = createSupabaseAdminClient();
    const own = () => admin.from("encyclopedia_domains");
    if (change === "primary") {
      if (domain.status !== "active") throw new OrgError("Faqat faol domen asosiy bo‘la oladi");
      must(await own().update({ is_primary: false }).eq("encyclopedia_id", ctx.org.id).eq("is_primary", true));
      must(await own().update({ is_primary: true, redirect_to_primary: false }).eq("id", domain.id).eq("encyclopedia_id", ctx.org.id));
    } else if (change === "disable") {
      must(await own().update({ status: "disabled", is_primary: false, redirect_to_primary: false }).eq("id", domain.id).eq("encyclopedia_id", ctx.org.id));
    } else {
      if (domain.is_primary) throw new OrgError("Asosiy domen o‘ziga yo‘naltirilmaydi");
      must(await own().update({ redirect_to_primary: change === "redirect" }).eq("id", domain.id).eq("encyclopedia_id", ctx.org.id));
    }
    await logOrg(ctx.org.id, ctx.userId, change === "primary" ? "domain.primary" : change === "disable" ? "domain.disable" : "domain.redirect", "domain", domain.hostname, { change });
    revalidatePath(`/tashkilot/${ctx.org.slug}`, "layout");
    refreshEncyclopediaSite(ctx.org, [domain.hostname, ...(ctx.org.host ? [ctx.org.host] : [])]);
    return { message: "Domen sozlamasi yangilandi" };
  });
}
