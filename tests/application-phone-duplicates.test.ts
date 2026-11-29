import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizedReportPhone, phoneDuplicateTotals } from "../src/app/(admin)/applications/phone-duplicates.ts";

test("same Uzbek phone matches despite country prefix and formatting", () => {
  for (const phone of ["+998 (90) 123-45-67", "998901234567", "90 123 45 67"]) {
    assert.equal(normalizedReportPhone(phone), "998901234567");
  }
  assert.equal(normalizedReportPhone("+1 (202) 555-0123"), "12025550123");
});
test("missing or invalid phone numbers never form duplicate groups", () => {
  for (const phone of [null, "", "unknown", "123", "user901234567"]) assert.equal(normalizedReportPhone(phone), null);
});
test("duplicate numbers and extra applications are distinct totals", () => {
  assert.deepEqual(phoneDuplicateTotals(new Map([["A", 3], ["B", 2], ["C", 1]])), { duplicatePhones: 2, extraApplications: 3 });
  assert.deepEqual(phoneDuplicateTotals(new Map()), { duplicatePhones: 0, extraApplications: 0 });
});
