import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { JOURNAL_EXTRACTION_PROMPT, journalFilename, parseJournalDocument, type JournalDocument } from "../src/lib/articles/journal-document.ts";
import { buildJournalPdf } from "../src/lib/articles/journal-pdf.ts";

const document: JournalDocument = {
  title: "O‘zbek va Ўзбек ilmiy maqolasi",
  authors: [{ full_name: "Xasanova Marjonbibi Hamdam qizi", affiliation_lines: ["Qarshi davlat universiteti", "026/15-guruh talabasi"] }],
  scientific_supervisor: null,
  abstract: "Qisqartirilmasin. ".repeat(40), keywords: "jadid, tarix; ma’rifat.",
  content_markdown: "## Kirish\r\n\r\n  Asl  imloo, g‘oya va рақамлар: 123!\r\n\r\n## Foydalanilgan adabiyotlar\r\n1. Eng oxirgi manba: https://example.uz/kitob",
};
test("PDF JSON preserves full annotation, source characters and optional supervisor", () => {
  assert.ok(document.abstract!.length > 400);
  for (const raw of [JSON.stringify(document), '```json\n' + JSON.stringify(document) + '\n```']) {
    const result = parseJournalDocument(raw); assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.document, document);
  }
  const result = parseJournalDocument(JSON.stringify({ ...document, scientific_supervisor: { full_name: "Ilmiy rahbar", affiliation_lines: ["Dotsent"] }, abstract: null, keywords: null }));
  assert.equal(result.ok, true);
});
test("invalid and incomplete JSON does not silently lose author or article fields", () => {
  for (const value of [{ ...document, authors: [] }, { ...document, title: " " }, { ...document, content_markdown: " " }, { ...document, authors: [{ full_name: " ", affiliation_lines: [] }] }, { ...document, unwanted: "field" }, { ...document, scientific_supervisor: "Unknown" }]) assert.equal(parseJournalDocument(JSON.stringify(value)).ok, false);
  assert.equal(parseJournalDocument("{").ok, false);
  assert.equal(parseJournalDocument("a".repeat(1200001)).ok, false);
});
test("PDF prompt separates journal metadata and preserves DOCX content without online summary limit", () => {
  for (const value of ["400 belgi cheklovi YO‘Q", "affiliation_lines", "scientific_supervisor", "null", "oxirgi adabiyot", "PDF yoki rasm yaratmang"]) assert.ok(JOURNAL_EXTRACTION_PROMPT.includes(value), value);
});
test("download filename cannot inject headers or paths", () => {
  const name = journalFilename('../"../../\r\nO‘zbek: ilmiy maqola');
  assert.ok(name.endsWith(".pdf")); assert.ok(!/[\r\n/\\":]/.test(name)); assert.ok(name.length <= 104);
});
test("real Unicode PDF paginates a long article, embeds the journal, and retains metadata", async () => {
  const input = { ...document, content_markdown: ("Asl matn va O‘zbek Ўзбек ma’lumotlar. ".repeat(160) + '\n\n').repeat(3) + 'Oxirgi manba: https://example.uz/' + 'a'.repeat(600) };
  const original = structuredClone(input);
  const bytes = await buildJournalPdf(input);
  const pdf = await PDFDocument.load(bytes);
  assert.deepEqual(input, original);
  assert.ok(pdf.getPageCount() >= 3); assert.equal(pdf.getTitle(), input.title);
  assert.equal(pdf.getAuthor(), input.authors[0].full_name);
  for (const page of pdf.getPages()) { assert.ok(Math.abs(page.getWidth() - 595.3) < 1); assert.ok(Math.abs(page.getHeight() - 841.89) < 1); }
});
test("unsupported glyphs return a clear error instead of drawing missing characters", async () => {
  await assert.rejects(buildJournalPdf({ ...document, title: "Maqola 🧪" }), /shrifti/);
});

test("PDF section labels run into prose while bibliography, tables and lists retain their blocks", async () => {
  const { journalBodyBlocks } = await import('../src/lib/articles/journal-pdf.ts');
  const blocks = journalBodyBlocks('## Kirish\n\nAsl **matn**.\n\n## Asosiy qism:\n\nDavomi.\n\n## Foydalanilgan adabiyotlar\n\n1. Kitob.\n\n## Jadval\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
  assert.equal(blocks[0].type, 'paragraph');
  if (blocks[0].type === 'paragraph') assert.deepEqual(blocks[0].children, [{ text: 'Kirish', bold: true }, { text: '. ', bold: true }, { text: 'Asl ' }, { text: 'matn', bold: true }, { text: '.' }]);
  if (blocks[1].type === 'paragraph') assert.equal(blocks[1].children.map(node => node.text).join(''), 'Asosiy qism: Davomi.');
  assert.deepEqual(blocks.slice(2).map(block => block.type), ['heading', 'paragraph', 'heading', 'table']);
});
