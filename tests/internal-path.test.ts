import { test } from "node:test";
import assert from "node:assert/strict";
import { internalPath } from "../src/lib/internal-path.ts";

test("kirishdan keyingi manzil faqat shu saytda qoladi", () => {
  for (const good of ["/", "/tashkilot/tdyu", "/taklif/abc?x=1#y"]) assert.equal(internalPath(good), good);
  for (const bad of ["https://evil.uz", "//evil.uz", "/\\evil.uz", "/\t/evil.uz", "/\n/evil.uz", "/x\\y", "", null, undefined]) {
    assert.equal(internalPath(bad), null, JSON.stringify(bad));
  }
  // Brauzer qanday o'qishi: qabul qilingan yo'l begona hostga chiqmaydi.
  assert.equal(new URL("/\t/evil.uz", "https://a.uz").host, "evil.uz");
});
