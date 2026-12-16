import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { defaultJournalDetails, publishedJournalDocument, journalExportDetailsSchema, journalExportRequestSchema, type PublishedPdfSource } from "../src/lib/articles/journal-export.ts";
import { buildJournalPdf } from "../src/lib/articles/journal-pdf.ts";
import { PDFDocument } from "pdf-lib";
const require = createRequire(import.meta.url);
const source: PublishedPdfSource = { id: "00000000-0000-4000-8000-000000000001", candidateId: "00000000-0000-4000-8000-000000000002", title: "Nashrdagi asl sarlavha", content: "## Kirish\r\n\r\nAsl  matn.\r\n\r\n| A | B |\r\n| --- | --- |\r\n| 1 | 2 |\r\n\r\n1. Oxirgi manba.", updatedAt: "2026-12-16T10:00:00+00:00", authorName: "Asl Muallif", excerpt: "Saqlangan annotatsiya", subtitle: null };
test("published content, tables, images and title come from the database; only PDF details change", () => {
  const original = structuredClone(source), details = defaultJournalDetails(source);
  details.author = { full_name: "PDF uchun ism", affiliation_lines: ["Universitet", "Fakultet", "1-kurs talabasi"] };
  details.scientific_supervisor = { full_name: "Ilmiy Rahbar", affiliation_lines: ["Dotsent"] };
  const pdf = publishedJournalDocument(source, details);
  assert.equal(pdf.content_markdown, source.content); assert.equal(pdf.title, source.title);
  assert.deepEqual(pdf.authors, [details.author]); assert.deepEqual(pdf.scientific_supervisor, details.scientific_supervisor);
  assert.deepEqual(source, original);
  assert.equal(publishedJournalDocument(source, { ...details, scientific_supervisor: null }).scientific_supervisor, null);
  const embedded = { ...source, content: '::image {"id":"1","url":"https://example.uz/image.png","alt":"Asl","caption":"1-rasm"}' };
  assert.equal(publishedJournalDocument(embedded, details).content_markdown, embedded.content);
});
test("author, supervisor, abstract and keywords can be omitted; no affiliation or keyword is invented", async () => {
  const defaults = defaultJournalDetails({ ...source, excerpt: null, subtitle: null });
  assert.deepEqual(defaults.author?.affiliation_lines, []); assert.equal(defaults.abstract, null); assert.equal(defaults.keywords, null);
  const details = { author: null, scientific_supervisor: null, abstract: null, keywords: null };
  assert.equal(journalExportDetailsSchema.safeParse(details).success, true);
  const doc = publishedJournalDocument(source, details);
  const pdf = await PDFDocument.load(await buildJournalPdf(doc, new Map(), { showAuthors: false }));
  assert.equal(pdf.getAuthor(), ""); assert.equal(doc.scientific_supervisor, null);
  assert.equal(journalExportDetailsSchema.safeParse({ ...details, scientific_supervisor: { full_name: " ", affiliation_lines: [] } }).success, false);
});
test("export request rejects user-supplied article content, JSON and missing article version", () => {
  const request = { articleId: source.id, updatedAt: source.updatedAt, details: defaultJournalDetails(source) };
  assert.equal(journalExportRequestSchema.safeParse(request).success, true);
  for (const input of [{ ...request, content: "Tampered" }, { ...request, json: "{}" }, { ...request, updatedAt: "" }, { ...request, details: { ...request.details, title: "Fake" } }]) assert.equal(journalExportRequestSchema.safeParse(input).success, false);
});

/** Exercise the real route with isolated auth/database/renderer dependencies; never touches production. */
function route(options: { allowed?: boolean; state?: string } = {}) {
  const ts = require("typescript");
  const code = ts.transpileModule(readFileSync("src/app/api/admin/articles/journal-pdf/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const calls: { reads: number; generated: unknown[]; audits: unknown[] } = { reads: 0, generated: [], audits: [] };
  const db = { from: (table: string) => { calls.reads++; const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ error: null, data: table === "candidates" ? { full_name: source.authorName } : { id: source.id, state: options.state ?? "published", candidate_id: source.candidateId, title: source.title, content: source.content, excerpt: source.excerpt, subtitle: source.subtitle, updated_at: source.updatedAt } }) }; return query; } };
  const dependencies: Record<string, unknown> = {
    "@/lib/auth": { checkPermission: async () => options.allowed === false ? null : { userId: "actor" } },
    "@/lib/supabase/admin": { createSupabaseAdminClient: () => db },
    "@/lib/audit": { logAudit: async (input: unknown) => { calls.audits.push(input); } },
    "@/lib/articles/journal-document": require("../src/lib/articles/journal-document.ts"),
    "@/lib/articles/journal-export": require("../src/lib/articles/journal-export.ts"),
    "@/lib/articles/media-server": { loadJournalImages: async () => new Map() },
    "@/lib/articles/journal-pdf": { buildJournalPdf: async (...args: unknown[]) => { calls.generated.push(args); return new Uint8Array([37, 80, 68, 70]); } },
  };
  const loadedModule = { exports: {} as { GET: (request: Request) => Promise<Response>; POST: (request: Request) => Promise<Response> } };
  new Function("require", "module", "exports", code)((name: string) => dependencies[name] ?? require(name), loadedModule, loadedModule.exports);
  return { ...loadedModule.exports, calls };
}
test("GET loads current published article; POST exports it with optional metadata and zero database writes", async () => {
  const api = route();
  const response = await api.GET(new Request(`http://localhost/api/admin/articles/journal-pdf?articleId=${source.id}`));
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const payload = await response.json(); assert.equal(payload.source.content, source.content); assert.equal(payload.details.author.full_name, source.authorName);
  const details = { ...payload.details, author: null, scientific_supervisor: { full_name: 'Teacher', affiliation_lines: ['Professor'] } };
  const pdf = await api.POST(new Request('http://localhost/api/admin/articles/journal-pdf', { method: 'POST', body: JSON.stringify({ articleId: source.id, updatedAt: source.updatedAt, details }) }));
  assert.equal(pdf.status, 200); assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  const [doc, , options] = api.calls.generated[0] as [{ title: string; content_markdown: string }, unknown, { showAuthors: boolean }];
  assert.equal(doc.title, source.title); assert.equal(doc.content_markdown, source.content); assert.equal(options.showAuthors, false); assert.equal(api.calls.audits.length, 1);
});
test("auth, publication state, stale version and altered-body requests stop before PDF generation", async () => {
  const request = (input: unknown) => new Request('http://localhost/api/admin/articles/journal-pdf', { method: 'POST', body: JSON.stringify(input) });
  const payload = { articleId: source.id, updatedAt: source.updatedAt, details: defaultJournalDetails(source) };
  const denied = route({ allowed: false }); assert.equal((await denied.POST(request(payload))).status, 403); assert.equal(denied.calls.reads, 0);
  const draft = route({ state: 'draft' }); assert.equal((await draft.POST(request(payload))).status, 409);
  const stale = route(); assert.equal((await stale.POST(request({ ...payload, updatedAt: 'old-version' }))).status, 409);
  const tampered = route(); assert.equal((await tampered.POST(request({ ...payload, content: 'Fake article' }))).status, 400);
  for (const api of [denied, draft, stale, tampered]) assert.equal(api.calls.generated.length, 0);
});
