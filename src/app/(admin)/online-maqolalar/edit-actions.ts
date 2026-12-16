"use server";
import { parseRichText } from "@/lib/articles/rich-text";
import { materializeMedia } from "@/lib/articles/media-document";
import { validateArticleImages } from "@/lib/articles/media-server";
import { z } from "zod";
import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { refreshPublicProfiles } from "@/lib/public-profile-refresh";
import { resolvePublicWebUrl } from "@/lib/post-studio/site-origin";
import { articleEditPatch, editDocumentSchema } from "@/lib/articles/edit-document";
import { isWideBanner } from "@/lib/articles/import-document";
import { checkSubmittable, SUBMIT_PROBLEM_TEXT } from "@/lib/articles/state";

const schema = z.object({
  id: z.uuid(), updatedAt: z.iso.datetime({ offset: true }), candidateId: z.uuid(),
  document: editDocumentSchema, subtitle: z.string().max(500),
  showSummary: z.boolean(), linkSubtitle: z.boolean(), heroUrl: z.url().max(1000).nullable(),
}).strict();

/** Apply edits in place. State, slug, published_at and submission history are never rewritten. */
export async function applyArticleEdits(input: unknown): Promise<{ ok: true; updatedAt: string; url: string | null; warning?: string } | { ok: false; error: string }> {
  const ctx = await requirePermission("articles.edit");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Maydonlarni tekshiring." };
  const { id, updatedAt, candidateId, document: rawDocument, subtitle, showSummary, linkSubtitle, heroUrl } = parsed.data;
  let document;
  try { document = materializeMedia(rawDocument); } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Rasmlarni tekshiring." }; }
  const patch = articleEditPatch(document, subtitle, showSummary, linkSubtitle);
  if (patch.subtitle && patch.subtitle.length > 500) return { ok: false, error: "Maqola tepasidagi annotatsiya 500 belgidan oshmasin. Uni faqat qisqa tavsif sifatida qoldirishingiz mumkin." };
  const db = createSupabaseAdminClient();
  try {
    const current = await db.from("member_articles").select("id,candidate_id,title,subtitle,excerpt,content,state,slug,hero_url,updated_at").eq("id", id).maybeSingle();
    if (current.error || !current.data) return { ok: false, error: "Maqola topilmadi." };
    const previous = current.data;
    if (previous.updated_at !== updatedAt) return { ok: false, error: "Maqola boshqa joyda o‘zgargan. Sahifani yangilab, tahrirlarni solishtiring." };
    if (candidateId !== previous.candidate_id) {
      await requirePermission("candidates.view");
      const candidate = await db.from("candidates").select("id").eq("id", candidateId).eq("status", "published").is("deleted_at", null).maybeSingle();
      if (candidate.error || !candidate.data) return { ok: false, error: "Yangi muallif nashrdagi nomzodlar orasida topilmadi." };
    }
    let dimensions: { hero_width: number; hero_height: number } | Record<string, never> = {};
    if (heroUrl !== previous.hero_url && heroUrl) {
      await requirePermission("media.upload");
      const gallery = db.storage.from("candidate-gallery");
      const prefix = gallery.getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
      const path = heroUrl.startsWith(prefix) ? heroUrl.slice(prefix.length) : "";
      if (!path || gallery.getPublicUrl(path).data.publicUrl !== heroUrl) return { ok: false, error: "Banner manzili noto‘g‘ri." };
      const media = await db.from("candidate_media").select("id,size_bytes").eq("bucket", "candidate-gallery").eq("path", path)
        .eq("candidate_id", candidateId).eq("uploaded_by", ctx.userId).in("mime_type", ["image/png", "image/jpeg", "image/webp"]).maybeSingle();
      if (media.error || !media.data || Number(media.data.size_bytes) > 8 * 1024 * 1024) return { ok: false, error: "Yangi banner tasdiqlanmadi." };
      const file = await gallery.download(path);
      if (file.error || !file.data || file.data.size > 8 * 1024 * 1024) return { ok: false, error: "Bannerni o‘qib bo‘lmadi." };
      const metadata = await sharp(Buffer.from(await file.data.arrayBuffer()), { limitInputPixels: 40_000_000 }).metadata();
      const rotated = metadata.orientation !== undefined && metadata.orientation >= 5;
      const width = rotated ? metadata.height : metadata.width, height = rotated ? metadata.width : metadata.height;
      if (!width || !height || !["png", "jpeg", "webp"].includes(metadata.format ?? "") || !isWideBanner(width, height)) return { ok: false, error: "Yangi banner 16:9 formatda bo‘lishi kerak." };
      dimensions = { hero_width: width, hero_height: height };
    }
    const changedImages = document.content_markdown !== previous.content;
    if (changedImages) {
      const oldUrls = new Set(parseRichText(previous.content).flatMap(block => block.type === "image" ? [block.url] : []));
      const newImage = parseRichText(document.content_markdown).some(block => block.type === "image" && !oldUrls.has(block.url));
      if (newImage) await requirePermission("media.upload");
      try { await validateArticleImages(document.content_markdown, candidateId, ctx.userId, previous.content); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Maqola rasmlarini tekshiring." }; }
    }
    if (["submitted", "in_review", "approved", "published"].includes(previous.state)) {
      const check = checkSubmittable({ title: patch.title, content: patch.content, heroUrl });
      if (!check.ok) return { ok: false, error: check.problems.map(p => SUBMIT_PROBLEM_TEXT[p]).join(" ") };
    }
    const lastRevision = await db.from("member_article_revisions").select("revision").eq("article_id", id).order("revision", { ascending: false }).limit(1).maybeSingle();
    if (lastRevision.error) return { ok: false, error: "Maqola tarixini tekshirib bo‘lmadi. Qayta urinib ko‘ring." };
    const saved = await db.from("member_articles").update({ ...patch, candidate_id: candidateId, hero_url: heroUrl,
      ...dimensions, ...(heroUrl !== previous.hero_url ? { hero_alt: null } : {}),
    }).eq("id", id).eq("updated_at", updatedAt).eq("state", previous.state).select("updated_at").maybeSingle();
    if (saved.error || !saved.data) return { ok: false, error: "Maqola o‘zgargan yoki saqlanmadi. Sahifani yangilab tekshiring." };
    const revision = await db.from("member_article_revisions").insert({ article_id: id, revision: (lastRevision.data?.revision ?? 0) + 1,
      title: document.title, subtitle: patch.subtitle, excerpt: document.summary || null, content: document.content_markdown,
      created_by: ctx.userId, is_autosave: false,
    });
    const changedFields = Object.entries({ ...patch, candidate_id: candidateId, hero_url: heroUrl }).filter(([key, value]) => previous[key as keyof typeof previous] !== value).map(([key]) => key);
    await logAudit({ actorId: ctx.userId, action: "article.updated", entityType: "member_article", entityId: id,
      oldValue: { title: previous.title, candidate_id: previous.candidate_id }, newValue: { title: document.title, candidate_id: candidateId },
      metadata: { source: "four_step_editor", changed_fields: changedFields, state: previous.state, banner_changed: heroUrl !== previous.hero_url },
    });
    refreshPublicProfiles([previous.candidate_id, candidateId]);
    for (const path of ["/online-maqolalar", "/online-maqolalar/nashrda", "/online-maqolalar/qoralamada", `/online-maqolalar/${id}/edit`, `/candidates/${previous.candidate_id}`, `/candidates/${candidateId}`]) revalidatePath(path);
    const url = previous.state === "published" && previous.slug ? `${await resolvePublicWebUrl()}/liderlar-online/${encodeURIComponent(previous.slug)}` : null;
    return { ok: true, updatedAt: saved.data.updated_at, url,
      ...(revision.error ? { warning: "O‘zgarishlar saqlandi, lekin tarix nusxasi saqlanmadi." } : {}),
    };
  } catch (error) {
    console.error("[online-edit] failed", error instanceof Error ? error.message : "database/storage failure");
    return { ok: false, error: "O‘zgarishlarni tatbiq etib bo‘lmadi. Qayta urinib ko‘ring." };
  }
}
