import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceImageLayout } from "../src/lib/candidates/evidence-image-layout.ts";

test("certificate pages retain order and aspect ratio within browser canvas bounds", () => {
  const result = evidenceImageLayout([{width:600,height:800},{width:800,height:600}]);
  assert.equal(result.pages.length,2);
  assert.equal(result.pages[0].height / result.pages[0].width,800/600);
  assert.equal(result.height,result.pages[0].height+result.pages[1].height);
  assert.ok(result.width<=1600);
  const large=evidenceImageLayout(Array.from({length:10},()=>({width:600,height:800})));
  assert.ok(large.height<=16000);
  assert.ok(large.width*large.height<=12_000_000);
});
test("empty, excessive or invalid page dimensions fail without dropping pages", () => {
  for(const pages of [[],Array.from({length:11},()=>({width:600,height:800})),[{width:NaN,height:100}],[{width:1,height:0}],[{width:Infinity,height:10}]]) assert.throws(()=>evidenceImageLayout(pages));
});
