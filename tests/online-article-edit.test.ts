import { test } from "node:test";
import assert from "node:assert/strict";
import { articleEditDocument, articleEditPatch, editDocumentSchema, replaceRichEditBlock, richEditBlocks } from "../src/lib/articles/edit-document.ts";
import { parseRichText } from "../src/lib/articles/rich-text.ts";

const body = '  ## Kirish\r\n\r\n  Asl  matn **qalin**.  \r\n> Bir\r\n> Ikki\r\n\r\n- Band\r\n• Band 2\r\n\\## Belgi\r\nOxirgi.';
const article = { id: 'a', candidate_id: 'b', title: 'Sarlavha', subtitle: 'Alohida', excerpt: null, content: body, hero_url: null, state: 'draft', updated_at: '', slug: null };
test('editable preview uses the same blocks as the public rich text parser', () => {
  for (const source of [body, '', '\n\n', '>\n> \n', '- Bir\n> Ikki\n### Uch', 'A\rB\r\rC']) {
    assert.deepEqual(richEditBlocks(source).map(item => item.block), parseRichText(source));
  }
});
test('changing one block preserves every byte around it, including CRLF and spaces', () => {
  const block = richEditBlocks(body)[1];
  const result = replaceRichEditBlock(body, block, 'Yangi **matn**');
  assert.equal(result, body.slice(0, block.start) + 'Yangi **matn**' + body.slice(block.end));
  assert.equal(replaceRichEditBlock(body, block, block.source), body);
  assert.throws(() => replaceRichEditBlock('x' + body, block, 'new'));
});
test('loading existing articles keeps the full text and restores hidden annotation', () => {
  const document = articleEditDocument(article, 'Muallif', 'Yashirilgan tavsif');
  assert.equal(document.content_markdown, body);
  assert.equal(document.summary, 'Yashirilgan tavsif');
  assert.equal(editDocumentSchema.parse({ ...document, content_markdown: '', summary: 'a'.repeat(600) }).content_markdown, '');
});
test('applying text edits preserves independent subtitles and never sets publication fields', () => {
  const document = articleEditDocument(article, 'Muallif', 'Tavsif');
  assert.deepEqual(articleEditPatch(document, 'Alohida', false, false), { title: 'Sarlavha', content: body, subtitle: 'Alohida', excerpt: null });
  assert.deepEqual(articleEditPatch(document, 'Alohida', true, true), { title: 'Sarlavha', content: body, subtitle: 'Tavsif', excerpt: 'Tavsif' });
  assert.equal(articleEditPatch(document, 'Alohida', false, true).subtitle, null);
  for (const key of ['state', 'slug', 'published_at', 'submitted_at']) assert.equal(key in articleEditPatch(document, '', true, true), false);
});
