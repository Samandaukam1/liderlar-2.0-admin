"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { refreshPublicProfiles } from "@/lib/public-profile-refresh";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  applyEditorialAction,
  type EditorialResult,
} from "@/lib/articles/editorial-service";
import { checkSubmittable, SUBMIT_PROBLEM_TEXT, TITLE_MAX_LENGTH, TITLE_MIN_LENGTH, type EditorAction } from "@/lib/articles/state";

/** Muharrir ruxsatini tekshiradi, amalni bajaradi va tegishli ro‘yxatlarni yangilaydi. */
export async function runEditorialAction(
  articleId: string,
  action: string,
  note: string,
): Promise<EditorialResult> {
  const ctx = await requirePermission("articles.edit");

  if (!isUuid(articleId)) return { ok: false, error: "Maqola tanlanmagan." };
  if (!isEditorAction(action)) return { ok: false, error: "Amal noto'g'ri." };
  if (typeof note !== "string") return { ok: false, error: "Izoh noto‘g‘ri." };

  const result = await applyEditorialAction({
    articleId,
    action,
    reviewerId: ctx.userId,
    note,
  });

  if (!result.ok) return result;

  revalidateArticleLists(result.candidateId);
  revalidatePath("/liderlar-online");
  return { ok: true };
}

const memberArticleSchema = z.object({
  title: z.string().trim().min(TITLE_MIN_LENGTH, "Sarlavha kamida 5 belgidan iborat bo‘lsin.").max(TITLE_MAX_LENGTH),
  subtitle: z.string().trim().max(500),
  excerpt: z.string().trim().max(600),
  content: z.string().max(200_000),
  hero_url: z.url().max(1000).optional(),
  hero_width: z.coerce.number().int().min(1).max(20_000).optional(),
  hero_height: z.coerce.number().int().min(1).max(20_000).optional(),
});

/** Nomzod nomidan yangi Online maqola yaratadi. */
export async function createMemberArticleAction(candidateId: string, form: FormData): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const ctx = await requirePermission("articles.create");
  if (!isUuid(candidateId)) return { ok: false, error: "Nomzod tanlanmagan." };
  const parsed = memberArticleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ma’lumotlarni tekshiring." };
  const submit = form.get("submit_review") === "on";
  if (submit) await requirePermission("articles.submit");
  const db = createSupabaseAdminClient();
  const candidate = await db.from("candidates").select("id").eq("id", candidateId).is("deleted_at", null).maybeSingle();
  if (candidate.error || !candidate.data) return { ok: false, error: "Nomzod topilmadi." };
  const { title, subtitle, excerpt, content, hero_url, hero_width, hero_height } = parsed.data;
  if (hero_url) {
    const gallery = db.storage.from("candidate-gallery");
    const prefix = gallery.getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
    const path = hero_url.startsWith(prefix) ? hero_url.slice(prefix.length) : "";
    if (!path || !hero_width || !hero_height || gallery.getPublicUrl(path).data.publicUrl !== hero_url) return { ok: false, error: "Banner rasmi noto‘g‘ri." };
    const media = await db.from("candidate_media").select("id").eq("bucket", "candidate-gallery").eq("path", path)
      .eq("candidate_id", candidateId).eq("uploaded_by", ctx.userId).in("mime_type", ["image/jpeg", "image/png", "image/webp"]).maybeSingle();
    if (media.error || !media.data) return { ok: false, error: "Yuklangan banner tasdiqlanmadi." };
  }
  if (submit) {
    const check = checkSubmittable({ title, content, heroUrl: hero_url });
    if (!check.ok) return { ok: false, error: check.problems.map((problem) => SUBMIT_PROBLEM_TEXT[problem]).join(" ") };
  }
  const { data, error } = await db.from("member_articles").insert({
    candidate_id: candidateId, submitted_by: ctx.userId, title, subtitle: subtitle || null, excerpt: excerpt || null,
    content, hero_url: hero_url ?? null, hero_width: hero_width ?? null, hero_height: hero_height ?? null,
    state: submit ? "submitted" : "draft", submitted_at: submit ? new Date().toISOString() : null,
  }).select("id").single();
  if (error || !data) return { ok: false, error: "Maqolani yaratib bo‘lmadi. Qayta urinib ko‘ring." };
  await logAudit({ actorId: ctx.userId, action: "article.created", entityType: "member_article", entityId: data.id,
    newValue: { title, candidate_id: candidateId, state: submit ? "submitted" : "draft" } });
  revalidateArticleLists(candidateId);
  return { ok: true, id: data.id };
}

/** Matn va bannerni saqlaydi. `updatedAt` bir vaqtda qilingan tahrirni bosib ketishdan saqlaydi. */
export async function updateMemberArticleAction(articleId: string, updatedAt: string, form: FormData): Promise<EditorialResult> {
  const ctx = await requirePermission("articles.edit");
  if (!isUuid(articleId) || !z.iso.datetime({ offset: true }).safeParse(updatedAt).success) {
    return { ok: false, error: "Maqola topilmadi." };
  }
  const parsed = memberArticleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ma’lumotlarni tekshiring." };

  const db = createSupabaseAdminClient();
  const { data: previous, error: readError } = await db.from("member_articles")
    .select("candidate_id, title, state, hero_url")
    .eq("id", articleId).eq("updated_at", updatedAt).maybeSingle();
  if (readError || !previous) return { ok: false, error: "Maqola o‘zgargan yoki topilmadi. Sahifani yangilang." };

  const { title, subtitle, excerpt, content, hero_url, hero_width, hero_height } = parsed.data;
  if (hero_url) {
    const gallery = db.storage.from("candidate-gallery");
    const prefix = gallery.getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
    const path = hero_url.startsWith(prefix) ? hero_url.slice(prefix.length) : "";
    if (!path || !hero_width || !hero_height || gallery.getPublicUrl(path).data.publicUrl !== hero_url) {
      return { ok: false, error: "Banner rasmi noto‘g‘ri." };
    }
    const { data: media, error: mediaError } = await db.from("candidate_media")
      .select("id")
      .eq("bucket", "candidate-gallery")
      .eq("path", path)
      .eq("candidate_id", previous.candidate_id)
      .eq("uploaded_by", ctx.userId)
      .in("mime_type", ["image/jpeg", "image/png", "image/webp"])
      .maybeSingle();
    if (mediaError || !media) return { ok: false, error: "Yuklangan banner tasdiqlanmadi." };
  }
  const submit = form.get("submit_review") === "on" && ["draft", "changes_requested"].includes(previous.state);
  if (submit) await requirePermission("articles.submit");
  if (submit || ["submitted", "in_review", "approved", "published"].includes(previous.state)) {
    const check = checkSubmittable({ title, heroUrl: hero_url ?? previous.hero_url, content });
    if (!check.ok) return { ok: false, error: check.problems.map((problem) => SUBMIT_PROBLEM_TEXT[problem]).join(" ") };
  }

  const { data, error } = await db.from("member_articles")
    .update({
      title, subtitle: subtitle || null, excerpt: excerpt || null, content,
      ...(submit && { state: "submitted", submitted_at: new Date().toISOString(), review_note: null }),
      ...(hero_url && { hero_url, hero_width, hero_height, hero_alt: null }),
    })
    .eq("id", articleId).eq("updated_at", updatedAt).select("updated_at").maybeSingle();
  if (error || !data) return { ok: false, error: "Maqolani saqlab bo‘lmadi. Sahifani yangilang." };

  await logAudit({
    actorId: ctx.userId, action: "article.updated", entityType: "member_article", entityId: articleId,
    oldValue: { title: previous.title }, newValue: { title },
    metadata: { candidate_id: previous.candidate_id, banner_changed: Boolean(hero_url) },
  });
  revalidateArticleLists(previous.candidate_id);
  revalidatePath(`/online-maqolalar/${articleId}/edit`);
  refreshPublicProfiles([previous.candidate_id]);
  return { ok: true };
}

/** Server amali ro‘yxatlar va nomzod sahifasini yangilaydi. Brauzer alohida refresh yubormaydi. */
function revalidateArticleLists(candidateId: string) {
  revalidatePath("/online-maqolalar");
  revalidatePath("/online-maqolalar/nashrda");
  revalidatePath("/online-maqolalar/qoralamada");
  revalidatePath(`/candidates/${candidateId}`);
}

const ACTIONS = [
  "start_review",
  "request_changes",
  "approve",
  "publish",
  "reject",
  "archive",
  "unpublish",
] as const;

function isEditorAction(value: unknown): value is EditorAction {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}
