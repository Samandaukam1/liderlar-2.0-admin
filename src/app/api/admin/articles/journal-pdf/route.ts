import { NextResponse } from "next/server";
import { z } from "zod";
import { checkPermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { journalFilename } from "@/lib/articles/journal-document";
import { defaultJournalDetails, journalExportRequestSchema, publishedJournalDocument, type PublishedPdfSource } from "@/lib/articles/journal-export";
import { loadJournalImages } from "@/lib/articles/media-server";
import { buildJournalPdf } from "@/lib/articles/journal-pdf";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_REQUEST_BYTES = 250_000;
const requestSchema = journalExportRequestSchema;
const noStore = { "Cache-Control": "private, no-store" };

async function loadSource(id: string): Promise<{ source: PublishedPdfSource } | { error: string; status: number }> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("member_articles").select("id,state,candidate_id,title,content,excerpt,subtitle,updated_at").eq("id", id).maybeSingle();
  if (error) return { error: "Maqolani yuklab bo‘lmadi.", status: 500 };
  if (!data || data.state !== "published") return { error: "Faqat nashrdagi maqola uchun PDF olish mumkin.", status: 409 };
  const author = await db.from("candidates").select("full_name").eq("id", data.candidate_id).maybeSingle();
  if (author.error || !author.data?.full_name) return { error: "Muallif ma’lumotini yuklab bo‘lmadi.", status: 500 };
  return { source: { id: data.id, candidateId: data.candidate_id, title: data.title, content: data.content,
    excerpt: data.excerpt, subtitle: data.subtitle, updatedAt: data.updated_at, authorName: author.data.full_name } };
}

export async function GET(request: Request) {
  if (!await checkPermission("articles.view")) return NextResponse.json({ error: "Ruxsat yo‘q." }, { status: 403, headers: noStore });
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("articleId"));
  if (!id.success) return NextResponse.json({ error: "Maqola ID’si noto‘g‘ri." }, { status: 400, headers: noStore });
  const loaded = await loadSource(id.data);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status, headers: noStore });
  return NextResponse.json({ source: loaded.source, details: defaultJournalDetails(loaded.source) }, { headers: noStore });
}

export async function POST(request: Request) {
  const ctx = await checkPermission("articles.view");
  if (!ctx) return NextResponse.json({ error: "Ruxsat yo‘q." }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) return NextResponse.json({ error: "So‘rov juda katta." }, { status: 413 });
  let payload: z.infer<typeof requestSchema>;
  try {
    const source = await request.text();
    if (new TextEncoder().encode(source).length > MAX_REQUEST_BYTES) return NextResponse.json({ error: "So‘rov juda katta." }, { status: 413 });
    const parsed = requestSchema.safeParse(JSON.parse(source));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Maydonlarni tekshiring." }, { status: 400 });
    payload = parsed.data;
  } catch { return NextResponse.json({ error: "So‘rov noto‘g‘ri." }, { status: 400 }); }
  const loaded = await loadSource(payload.articleId);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  const source = loaded.source;
  if (payload.updatedAt !== source.updatedAt) return NextResponse.json({ error: "Maqola o‘zgargan. Oynadagi “Maqolani yangilash”ni bosing va qayta tekshiring." }, { status: 409 });
  try {
    const document = publishedJournalDocument(source, payload.details);
    const images = await loadJournalImages(document.content_markdown, source.candidateId, source.content);
    const bytes = await buildJournalPdf(document, images, { showAuthors: payload.details.author !== null });
    await logAudit({ actorId: ctx.userId, action: "article.pdf_exported", entityType: "member_article", entityId: source.id, metadata: { bytes: bytes.length, source: "published_article", article_updated_at: source.updatedAt } });
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="liderlar-online-maqola.pdf"; filename*=UTF-8''${encodeURIComponent(journalFilename(source.title))}`,
      ...noStore, "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    console.error("[journal-pdf]", error instanceof Error ? error.message : "generation failed");
    return NextResponse.json({ error: error instanceof Error && /shrifti|100 sahifa|rasm|Rasm|Jadval/.test(error.message) ? error.message : "PDF yaratilmadi. Maydonlarni tekshirib qayta urinib ko‘ring." }, { status: 422 });
  }
}
