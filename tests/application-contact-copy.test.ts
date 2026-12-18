import { test } from "node:test";
import assert from "node:assert/strict";
import { applicationContactCopy } from "../src/lib/application-contact-copy.ts";

test("contact copy uses uppercase name, a blank line, phone and Telegram separated by a middle dot", () => {
  assert.deepEqual(applicationContactCopy({ full_name: 'Test Muallif', phone: '+998900000001', telegram: '@test_user' }), {
    text: 'TEST MUALLIF\n\n+998900000001 · @test_user', html: '<strong>TEST MUALLIF</strong><br><br>+998900000001 · @test_user',
  });
});
test("missing contacts and Telegram-as-phone do not produce empty separators or duplicate values", () => {
  assert.equal(applicationContactCopy({ full_name: 'Test', phone: null, telegram: null }).text, 'TEST');
  assert.equal(applicationContactCopy({ full_name: 'Test', phone: '+998900000001', telegram: '+998900000001' }).text, 'TEST\n\n+998900000001');
  assert.equal(applicationContactCopy({ full_name: 'Test', telegram: 'test_user' }).text, 'TEST\n\n@test_user');
  assert.equal(applicationContactCopy({ full_name: 'Test', telegram: 'https://t.me/test_user' }).text, 'TEST\n\n@test_user');
});
test("rich clipboard markup escapes user text instead of interpreting it as HTML", () => {
  const copy = applicationContactCopy({ full_name: '<b>Test & Name</b>', phone: '"Phone"', telegram: null });
  assert.equal(copy.text, '<B>TEST & NAME</B>\n\n"Phone"');
  assert.equal(copy.html, '<strong>&lt;B&gt;TEST &amp; NAME&lt;/B&gt;</strong><br><br>&quot;Phone&quot;');
});
