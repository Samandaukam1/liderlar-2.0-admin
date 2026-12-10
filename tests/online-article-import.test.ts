import { test } from "node:test";
import assert from "node:assert/strict";
import { ONLINE_ARTICLE_IMPORT_PROMPT, finishImportedPublication, importDocumentSchema, isExactImportAuthor, isWideBanner, parseImportDocument } from "../src/lib/articles/import-document.ts";
import { parseRichText } from "../src/lib/articles/rich-text.ts";
import { buildSearchIndex, searchIndex } from "../src/lib/vip/bot-search.ts";

const content = '## Kirish\r\n\r\nO‘zgarmasin: imloo, 2 + 2 = 4; (2026).  Ikki bo‘shliq!\n' + 'Asl matn oʻz holicha saqlanadi. '.repeat(8) + '\n## Foydalanilgan adabiyotlar\n1. Kitob, 2020.\n2. Oxirgi manba: https://example.uz/a';
const document = { author_name: "Aliyev Sardor Olim o‘g‘li", title: "Asl maqola sarlavhasi", summary: "Maqolaning qisqa annotatsiyasi.", content_markdown: content };

test("JSON import preserves every body character, punctuation, whitespace and reference", () => {
  const source = JSON.stringify(document);
  for (const input of [source, `\`\`\`json\n${source}\n\`\`\``]) {
    const result = parseImportDocument(input);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.document.content_markdown, content);
  }
  const poem = 'Misra bir.\n  Misra ikki!\n\n' + 'Band matni.\n'.repeat(25);
  assert.equal(importDocumentSchema.parse({ ...document, content_markdown: poem }).content_markdown, poem);
});
test("invalid, incomplete and oversized AI responses are rejected before publication", () => {
  for (const input of ['{', JSON.stringify({ ...document, summary: null }), JSON.stringify({ ...document, summary: '' }), JSON.stringify({ ...document, keywords: ['x'] }), JSON.stringify({ ...document, content_markdown: 'short' }), 'x'.repeat(1_000_001)]) assert.equal(parseImportDocument(input).ok, false);
});
test("prompt explicitly restricts source boundaries, exact text and supported formatting", () => {
  for (const required of ['BIRORTA SO‘Z', 'TINISH BELGISI', 'Kirish', 'ENG OXIRGI BANDI', 'Keywords', 'She’rning misralari', 'summary HECH QACHON null', '## sarlavha', '16:9', 'DOCX']) assert.ok(ONLINE_ARTICLE_IMPORT_PROMPT.includes(required), required);
});
test("banner dimensions are bounded and 16:9 is enforced", () => {
  for (const [w, h] of [[1600,900],[1920,1080],[1536,864]]) assert.equal(isWideBanner(w,h),true);
  for (const [w,h] of [[1000,1000],[0,900],[16000,9000],[1600.5,900],[800,4500]]) assert.equal(isWideBanner(w,h),false);
});
test("author search suggests spelling/script variants without silently selecting them", () => {
  const entries = [{ id:'a', fullName:'Норқулова Шаҳло Нурмуҳаммад қизи', published:true },{ id:'b', fullName:'Aliyev Sardor Olim o‘g‘li', published:true }];
  const suggestions = searchIndex(buildSearchIndex(entries), 'Norqulova Shahlo', 8);
  assert.equal(suggestions[0]?.id,'a');
  assert.equal(isExactImportAuthor('Aliyev Sardor Olim oʻgʻli',entries[1].fullName),true);
  assert.equal(isExactImportAuthor('Aliyev Sardor',entries[1].fullName),false);
});
test("rich text body treats script tags as text and unsafe URLs as non-links", () => {
  const blocks=parseRichText('## Kirish\n<script>alert(1)</script>\n[x](javascript:alert(1))\n> Iqtibos');
  assert.equal(blocks[0].type,'heading');
  assert.ok(JSON.stringify(blocks).includes('<script>'));
  assert.equal(JSON.stringify(blocks).includes('"href":"javascript:'),false);
});
test("publication records approval before publish, then resumes only unfinished steps", async () => {
  for (const [state, expected] of [['submitted',['approve','publish']],['in_review',['approve','publish']],['approved',['publish']],['published',[]]] as const) {
    const calls:string[]=[];
    assert.deepEqual(await finishImportedPublication(state, async action=>{calls.push(action);return {ok:true};}),{ok:true});
    assert.deepEqual(calls,expected);
  }
  let calls=0;
  assert.equal((await finishImportedPublication('rejected',async()=>{calls++;return {ok:true};})).ok,false);
  assert.equal(calls,0);
  const failed=await finishImportedPublication('submitted',async()=>{calls++;return {ok:false,error:'conflict'};});
  assert.deepEqual(failed,{ok:false,error:'conflict'});
  assert.equal(calls,1);
});
