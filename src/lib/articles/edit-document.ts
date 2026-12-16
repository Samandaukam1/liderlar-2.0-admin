import { articleImagesSchema, mediaDocumentError, editableMedia } from "./media-document.ts";
import { z } from "zod";
import { parseRichText, type RichBlock } from "./rich-text.ts";

export const editDocumentSchema = z.object({
  images: articleImagesSchema,
  author_name: z.string().min(1).max(200),
  title: z.string().min(5, "Sarlavha kamida 5 belgi bo‘lsin.").max(300),
  summary: z.string().max(600, "Qisqa tavsif 600 belgidan oshmasin."),
  content_markdown: z.string().max(200_000),
}).strict().superRefine((doc, ctx) => { const error = mediaDocumentError(doc); if (error) ctx.addIssue({ code: "custom", message: error }); });
export type EditDocument = z.infer<typeof editDocumentSchema>;
export interface EditableArticle {
  id: string; candidate_id: string; title: string; subtitle: string | null;
  excerpt: string | null; content: string; hero_url: string | null; state: string;
  updated_at: string; slug: string | null;
}
export interface RichEditBlock { block: RichBlock; start: number; end: number; source: string; }

/** Match public block grouping, retaining original offsets and CRLF/spacing outside the edited block. */
export function richEditBlocks(source: string): RichEditBlock[] {
  const groups: { start: number; end: number; type: string }[] = [];
  for (const match of source.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
    if (!match[0]) continue;
    const raw = match[0].replace(/\r\n$|[\r\n]$/, "");
    const line = raw.trim();
    if (!line) { groups.push({ start: match.index!, end: match.index!, type: "empty" }); continue; }
    const type = /^\|.*\|$/.test(line) ? "table" : /^>\s?/.test(line) ? "quote" : /^[-•]\s+.+/.test(line) ? "list" : "single";
    const last = groups.at(-1);
    if (type !== "single" && last?.type === type) last.end = match.index! + raw.length;
    else groups.push({ start: match.index!, end: match.index! + raw.length, type });
  }
  return groups.flatMap(group => {
    if (group.type === "empty") return [];
    const text = source.slice(group.start, group.end);
    return parseRichText(text).map(block => ({ block, start: group.start, end: group.end, source: text }));
  });
}
export function replaceRichEditBlock(source: string, block: Pick<RichEditBlock, "start" | "end" | "source">, replacement: string) {
  if (source.slice(block.start, block.end) !== block.source) throw new Error("Matn o‘zgargan. Blokni qayta oching.");
  return source.slice(0, block.start) + replacement + source.slice(block.end);
}
export function articleEditDocument(article: EditableArticle, authorName: string, hiddenSummary?: string | null): EditDocument {
  return editableMedia({ author_name: authorName, title: article.title, summary: article.excerpt ?? hiddenSummary ?? "", content_markdown: article.content });
}
/** Never changes slug, published_at or state. Keep a separate existing subtitle unless explicitly edited. */
export function articleEditPatch(document: EditDocument, subtitle: string, showSummary: boolean, linkSubtitle: boolean) {
  return { title: document.title, content: document.content_markdown,
    subtitle: linkSubtitle ? (showSummary ? document.summary || null : null) : subtitle || null,
    excerpt: showSummary ? document.summary || null : null };
}
