import { test } from "node:test";
import assert from "node:assert/strict";
import { applicationUsernameTotals, telegramUsername, uniqueApplicationUsernames } from "../src/app/(admin)/applications/new-applications-txt.ts";

test("daily report matches export for usernames with different phones, formats and casing", () => {
  const rows = [
    { full_name: "A", telegram: "@Ali123", phone: "+998901111111" },
    { full_name: "B", telegram: "https://t.me/ali123/", phone: "+998902222222" },
    { full_name: "C", telegram: "OTHER123", phone: "+998901111111" },
    { full_name: "D", telegram: null, phone: "+998901111111" },
    { full_name: "E", telegram: "invalid", phone: null },
    { full_name: "F", telegram: "@ALI123", phone: null },
    { full_name: "G", telegram: "+998901111111", phone: null },
  ];
  const counts = new Map<string, number>();
  // Accumulate across multiple pages, as the report does.
  for (const page of [rows.slice(0, 2), rows.slice(2)]) {
    for (const row of page) {
      const username = telegramUsername(row.telegram)?.toLowerCase();
      if (username) counts.set(username, (counts.get(username) ?? 0) + 1);
    }
  }
  const totals = applicationUsernameTotals(counts);
  const exported = uniqueApplicationUsernames(rows);
  assert.equal(totals.duplicates, rows.length - exported.length);
  assert.equal(totals.withUsername, exported.filter(row => telegramUsername(row.telegram)).length);
  assert.deepEqual(totals, { withUsername: 3, duplicates: 2 });
  assert.equal(rows.length - totals.duplicates, 5);
});

test("empty report has zero username totals", () => {
  assert.deepEqual(applicationUsernameTotals(new Map()), { withUsername: 0, duplicates: 0 });
});
