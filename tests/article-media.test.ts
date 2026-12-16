import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRichText, richTextToPlain, readRichImage } from "../src/lib/articles/rich-text.ts";
import { materializeMedia, editableMedia, mediaDocumentError } from "../src/lib/articles/media-document.ts";
import { parseImportDocument } from "../src/lib/articles/import-document.ts";
import { richEditBlocks, replaceRichEditBlock } from "../src/lib/articles/edit-document.ts";
import { buildJournalPdf } from "../src/lib/articles/journal-pdf.ts";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
const url = "https://media.example.uz/storage/v1/object/public/candidate-gallery/2026-12/diagram.png";
const table = '| Ko‘rsatkich | Qiymat | Izoh |\r\n| --- | ---: | :---: |\r\n| **A** | 120 | |\r\n| B\\|C | 0 | *Asl* |';
const doc = { author_name: "Muallif Ismi", title: "Ilmiy maqola", summary: "Qisqa tavsif", content_markdown: "Asl  matn, xatoo. ".repeat(15) + '\r\n\r\n' + table + '\r\n\r\n{{image:1}}\r\n\r\n1. Asl adabiyot.', images: [{ id: "1", alt: "Diagramma", caption: "1-rasm. Asl izoh", url }] };

test("table keeps empty cells, escaped pipes, source order, formatting and numeric alignment", () => {
  const blocks = parseRichText(table); assert.equal(blocks.length, 1);
  const block = blocks[0]; if (block.type !== "table") return assert.fail("Expected table");
  assert.deepEqual(block.align, ["left", "right", "center"]);
  assert.deepEqual(block.rows[0][0], [{ text: "A", bold: true }]);
  assert.deepEqual(block.rows[0][2], []);
  assert.equal(block.rows[1][0][0].text, "B|C");
  assert.equal(richTextToPlain(table), "Ko‘rsatkich | Qiymat | Izoh\nA | 120 | \nB|C | 0 | Asl");
});
test("malformed and escaped tables stay literal; legacy paragraphs, references and HTML remain text", () => {
  for (const content of ['| a | b |\n| --- | --- |\n| broken |', '\\| a |\n\\| --- |', '1. Kitob\n2. https://example.uz\n<tag>Asl</tag>']) {
    assert.ok(parseRichText(content).every(block => block.type === "paragraph"));
  }
});
test("image slots compile at their exact offsets and reopen without losing caption, alt or URL", () => {
  assert.equal(parseImportDocument(JSON.stringify(doc)).ok, true);
  const saved = materializeMedia(doc);
  assert.ok(!('images' in saved));
  assert.equal(saved.content_markdown.replace(/::image [^\r\n]+/, '{{image:1}}'), doc.content_markdown);
  assert.deepEqual(editableMedia(saved), doc);
  const image = parseRichText(saved.content_markdown).find(block => block.type === "image");
  assert.deepEqual(image, { type: "image", ...doc.images[0] });
  const legacy = { ...doc }; delete (legacy as Partial<typeof doc>).images;
  legacy.content_markdown = "Old  content.\r\n1. Reference.";
  assert.deepEqual(materializeMedia(legacy), legacy);
});
test("missing, duplicate, extra slots and unsafe sources are rejected without dropping content", () => {
  const missing = { ...doc, images: [{ ...doc.images[0], url: undefined }] };
  assert.equal(mediaDocumentError(missing), null);
  assert.throws(() => materializeMedia(missing), /rasmlarni yuklang/);
  for (const value of [{ ...doc, images: [] }, { ...doc, images: [...doc.images, ...doc.images] }, { ...doc, content_markdown: doc.content_markdown + '\n{{image:1}}' }, { ...doc, content_markdown: doc.content_markdown.replace('{{image:1}}', 'inline {{image:1}} text') }, { ...doc, images: [{ ...doc.images[0], url: 'javascript:alert(1)' }] }]) assert.equal(parseImportDocument(JSON.stringify(value)).ok, false);
  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'http://localhost/image.png']) assert.equal(readRichImage('::image ' + JSON.stringify({ id: '1', url: bad, alt: '', caption: '' })), null);
});
test("editing a whole table preserves CRLF and every byte outside it", () => {
  const blocks = richEditBlocks(doc.content_markdown);
  assert.deepEqual(blocks.map(block => block.block), parseRichText(doc.content_markdown));
  const block = blocks.find(block => block.block.type === "table")!;
  assert.equal(replaceRichEditBlock(doc.content_markdown, block, block.source), doc.content_markdown);
  const next = replaceRichEditBlock(doc.content_markdown, block, block.source.replace('120', '121'));
  assert.equal(next, doc.content_markdown.replace('120', '121'));
});
test("PDF embeds a real image, paginates long rows and wide tables, and does not mutate input", async () => {
  const bytes = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#13bce4' } }).png().toBuffer();
  const input = { title: doc.title, authors: [{ full_name: doc.author_name, affiliation_lines: [] }], scientific_supervisor: null, abstract: null, keywords: null,
    content_markdown: '| A | B |\n| --- | --- |\n| ' + 'uzun '.repeat(1400) + ' | Oxirgi qiymat |\n\n' + table + '\n\n| A | B | C | D | E | F | G | H | I |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |\n\n{{image:1}}\n\n1. Oxirgi adabiyot.', images: doc.images };
  const before = structuredClone(input);
  const pdf = await PDFDocument.load(await buildJournalPdf(input, new Map([[url, bytes]])));
  assert.deepEqual(input, before); assert.ok(pdf.getPageCount() > 2);
  assert.ok(pdf.context.enumerateIndirectObjects().some(([, object]) => object instanceof PDFRawStream && String(object.dict.get(PDFName.of('Subtype'))) === '/Image'));
  await assert.rejects(buildJournalPdf(input), /rasmi yuklanmagan/);
});
