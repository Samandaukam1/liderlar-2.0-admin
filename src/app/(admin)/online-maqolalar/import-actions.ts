"use server";
import { materializeMedia } from "@/lib/articles/media-document";
import { validateArticleImages } from "@/lib/articles/media-server";

import sharp from "sharp";
import { loadSearchBatches } from "@/lib/candidate-script-search";
import { resolvePublicWebUrl } from "@/lib/post-studio/site-origin";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { buildSearchIndex, searchIndex, type SearchEntry } from "@/lib/vip/bot-search";
import { importDocumentSchema, finishImportedPublication, isExactImportAuthor, isWideBanner, type ImportAuthor } from "@/lib/articles/import-document";
import { applyEditorialAction } from "@/lib/articles/editorial-service";

let authorCache: { at: number; entries: SearchEntry[] } | null = null;

/** Small name index, reused briefly; publication always rechecks the selected candidate. */
export async function findImportAuthors(query: string): Promise<{ ok: true; authors: ImportAuthor[] } | { ok: false; error: string }> {
  const ctx = await requirePermission("candidates.view");
  if (!ctx.permissions.has("articles.create") && !ctx.permissions.has("articles.edit")) return { ok: false, error: "Muallif qidirish uchun ruxsat yo‘q." };
  if (typeof query !== "string" || query.trim().length < 2 || query.length > 200) return { ok: true, authors: [] };
  try {
    const db = createSupabaseAdminClient();
    if (!authorCache || Date.now() - authorCache.at > 60_000) {
      const rows = await loadSearchBatches((from, to) => db.from("candidates").select("id,full_name", from === 0 ? { count: "exact" } : {})
        .eq("status", "published").is("deleted_at", null).order("id").range(from, to));
      const entries: SearchEntry[] = rows.map(row => ({ id: row.id, fullName: row.full_name, published: true }));
      authorCache = { at: Date.now(), entries };
    }
    const matches = searchIndex(buildSearchIndex(authorCache.entries), query, 8);
    if (!matches.length) return { ok: true, authors: [] };
    const { data, error } = await db.from("candidates").select("id,full_name,slug,avatar_url,regions(name)")
      .in("id", matches.map(row => row.id)).eq("status", "published").is("deleted_at", null);
    if (error) throw error;
    const order = new Map(matches.map((row, index) => [row.id, index]));
    const authors = (data ?? []).map(row => ({ id: row.id, full_name: row.full_name, slug: row.slug,
      avatar_url: row.avatar_url, region: (row.regions as unknown as { name: string } | null)?.name ?? null,
      exact: isExactImportAuthor(query, row.full_name),
    })).sort((a, b) => Number(b.exact) - Number(a.exact) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return { ok: true, authors };
  } catch { return { ok: false, error: "Mualliflarni qidirib bo‘lmadi. Qayta urinib ko‘ring." }; }
}

const publishSchema = z.object({
  requestId: z.uuid(), candidateId: z.uuid(), document: importDocumentSchema,
  showSummary: z.boolean(), heroUrl: z.url().max(1000),
  reviewed: z.literal(true),
});

/** A stable client UUID makes retries resume the same article instead of inserting copies. */
export async function publishImportedArticle(input: unknown): Promise<{ ok: true; id: string; slug: string; url: string } | { ok: false; error: string }> {
  const ctx = await requirePermission("articles.create");
  await requirePermission("articles.edit");
  await requirePermission("articles.submit");
  await requirePermission("articles.publish");
  await requirePermission("candidates.view");
  await requirePermission("media.upload");
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ma’lumotlarni tekshiring." };
  const { requestId, candidateId, document: rawDocument, showSummary, heroUrl } = parsed.data;
  let document;
  try { document = materializeMedia(rawDocument); await validateArticleImages(document.content_markdown, candidateId, ctx.userId); } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Rasmlarni tekshiring." }; }
  const db = createSupabaseAdminClient();
  try {
    const candidate = await db.from("candidates").select("id").eq("id", candidateId).eq("status", "published").is("deleted_at", null).maybeSingle();
    if (candidate.error || !candidate.data) return { ok: false, error: "Tanlangan muallif nashrdagi nomzodlar orasida topilmadi." };
    const gallery = db.storage.from("candidate-gallery");
    const prefix = gallery.getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");
    const objectPath = heroUrl.startsWith(prefix) ? heroUrl.slice(prefix.length) : "";
    if (!objectPath || gallery.getPublicUrl(objectPath).data.publicUrl !== heroUrl) return { ok: false, error: "Banner manzili noto‘g‘ri." };
    const media = await db.from("candidate_media").select("id,size_bytes")
      .eq("bucket", "candidate-gallery").eq("path", objectPath).eq("candidate_id", candidateId)
      .eq("uploaded_by", ctx.userId).in("mime_type", ["image/jpeg", "image/png", "image/webp"]).maybeSingle();
    if (media.error || !media.data || Number(media.data.size_bytes) > 8 * 1024 * 1024) return { ok: false, error: "Yuklangan banner tasdiqlanmadi." };
    const file = await gallery.download(objectPath);
    if (file.error || !file.data || file.data.size > 8 * 1024 * 1024) return { ok: false, error: "Bannerni o‘qib bo‘lmadi." };
    const meta = await sharp(Buffer.from(await file.data.arrayBuffer()), { limitInputPixels: 40_000_000 }).metadata();
    const rotated = meta.orientation !== undefined && meta.orientation >= 5;
    const width = rotated ? meta.height : meta.width, height = rotated ? meta.width : meta.height;
    if (!width || !height || !["jpeg", "png", "webp"].includes(meta.format ?? "") || !isWideBanner(width, height)) return { ok: false, error: "Banner 16:9 formatda bo‘lishi kerak." };

    const visibleSummary = showSummary ? document.summary : null;
    const existing = await db.from("member_articles").select("id,state,slug,title,content,subtitle,excerpt,hero_url,candidate_id,submitted_by")
      .eq("id", requestId).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data && (existing.data.submitted_by !== ctx.userId || existing.data.candidate_id !== candidateId ||
      existing.data.title !== document.title || existing.data.content !== document.content_markdown ||
      existing.data.hero_url !== heroUrl || existing.data.excerpt !== visibleSummary || existing.data.subtitle !== visibleSummary)) {
      return { ok: false, error: "Bu qoralama allaqachon boshqa mazmunda saqlangan. Maqolalar bo‘limidan tekshiring." };
    }
    if (!existing.data) {
      const created = await db.from("member_articles").insert({ id: requestId, candidate_id: candidateId,
        submitted_by: ctx.userId, title: document.title, subtitle: visibleSummary, excerpt: visibleSummary,
        content: document.content_markdown, hero_url: heroUrl, hero_width: width, hero_height: height,
        state: "submitted", submitted_at: new Date().toISOString(),
      });
      if (created.error) {
        return { ok: false, error: created.error.code === "23505" ? "Maqola boshqa so‘rovda saqlanmoqda. Qayta urinib ko‘ring." : "Maqolani saqlab bo‘lmadi. Qayta urinib ko‘ring." };
      }
      await logAudit({ actorId: ctx.userId, action: "article.created", entityType: "member_article", entityId: requestId, metadata: { source: "json_import", candidate_id: candidateId, show_summary: showSummary } });
    }
    // Preserve the supplied annotation privately even when it is hidden on the publication.
    const revision = await db.from("member_article_revisions").upsert({ article_id: requestId, revision: 1,
      title: document.title, subtitle: null, excerpt: document.summary, content: document.content_markdown,
      created_by: ctx.userId, is_autosave: false,
    }, { onConflict: "article_id,revision", ignoreDuplicates: true });
    if (revision.error) return { ok: false, error: "Qoralama saqlandi, lekin manba nusxasi saqlanmadi. Qayta urinib ko‘ring." };
    const state = existing.data?.state ?? "submitted";
    const publication = await finishImportedPublication(state, action => applyEditorialAction({ articleId: requestId, action, reviewerId: ctx.userId, note: "" }));
    if (!publication.ok) return publication;
    const saved = await db.from("member_articles").select("slug").eq("id", requestId).eq("state", "published").single();
    if (saved.error || !saved.data?.slug) return { ok: false, error: "Nashr holatini tekshirib bo‘lmadi. Qayta urinib ko‘ring." };
    for (const path of ["/online-maqolalar", "/online-maqolalar/nashrda", "/online-maqolalar/qoralamada", `/candidates/${candidateId}`]) revalidatePath(path);
    const base = await resolvePublicWebUrl();
    return { ok: true, id: requestId, slug: saved.data.slug, url: `${base}/liderlar-online/${encodeURIComponent(saved.data.slug)}` };
  } catch (error) {
    console.error("[online-import] failed", error instanceof Error ? error.message : "storage/database failure");
    return { ok: false, error: "Maqolani nashr qilib bo‘lmadi. Qoralama saqlangan bo‘lishi mumkin; qayta urinish nusxa yaratmaydi." };
  }
}
