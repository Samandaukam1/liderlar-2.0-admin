import { z } from "zod";
import { journalDocumentSchema, type JournalDocument } from "./journal-document.ts";

const person = z.object({
  full_name: z.string().trim().min(1, "Ism-familiyani kiriting.").max(300),
  affiliation_lines: z.array(z.string().max(1000)).max(12, "Ko‘pi bilan 12 qator ma’lumot kiriting."),
}).strict();
/** Extra PDF fields only: article title/content are always read from the published record. */
export const journalExportDetailsSchema = z.object({
  author: person.nullable(), scientific_supervisor: person.nullable(),
  abstract: z.string().max(20000).nullable(), keywords: z.string().max(6000).nullable(),
}).strict();
export const journalExportRequestSchema = z.object({ articleId: z.uuid(), updatedAt: z.string().min(1).max(100), details: journalExportDetailsSchema }).strict();
export type JournalExportDetails = z.infer<typeof journalExportDetailsSchema>;
export interface PublishedPdfSource {
  id: string; candidateId: string; title: string; content: string; updatedAt: string;
  authorName: string; excerpt: string | null; subtitle: string | null;
}
export function defaultJournalDetails(source: PublishedPdfSource): JournalExportDetails {
  return { author: { full_name: source.authorName, affiliation_lines: [] }, scientific_supervisor: null,
    abstract: source.excerpt || source.subtitle || null, keywords: null };
}
export function publishedJournalDocument(source: PublishedPdfSource, input: JournalExportDetails): JournalDocument {
  const details = journalExportDetailsSchema.parse(input);
  return journalDocumentSchema.parse({ title: source.title,
    authors: [details.author ?? { full_name: source.authorName, affiliation_lines: [] }],
    scientific_supervisor: details.scientific_supervisor,
    abstract: details.abstract?.trim() ? details.abstract : null,
    keywords: details.keywords?.trim() ? details.keywords : null,
    content_markdown: source.content,
  });
}
