import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { formatNewApplications, uniqueApplicationUsernames } from "../src/app/(admin)/applications/new-applications-txt.ts";

const source = fs.readFileSync("src/app/(admin)/applications/new-applications-download.tsx", "utf8");
const handler = source.slice(source.indexOf("  function copyAndReview()"), source.indexOf("  function submitStart("));

async function run({ clipboardFails = false, result = "saved", completed = false, showPromoCode = false } = {}) {
  const events: string[] = [];
  let work: Promise<void> | undefined;
  const compiled = ts.transpile(`${handler}\ncopyAndReview();`, { target: ts.ScriptTarget.ES2022 });
  new Function("preview", "pending", "completed", "showPromoCode", "startTransition", "navigator", "completeNewApplicationsExport", "setPreview", "setCompleted", "toast", compiled)(
    { text: "CONTACTS", textWithPromo: "CONTACTS WITH PROMO", count: 2, receipt: { exportId: "receipt" } }, false, completed, showPromoCode,
    (callback: () => Promise<void>) => { work = callback(); },
    { clipboard: { writeText: async (text: string) => { assert.equal(text, showPromoCode ? "CONTACTS WITH PROMO" : "CONTACTS"); events.push("copy"); if (clipboardFails) throw new Error("denied"); } } },
    async () => { events.push("review"); return { status: result }; },
    () => events.push("close"), () => events.push("completed"), () => events.push("toast"),
  );
  await work;
  return events;
}

test("clipboard denial never changes the last application status", async () => {
  assert.deepEqual(await run({ clipboardFails: true }), ["copy", "toast"]);
});
test("successful copy happens before advancing the review marker", async () => {
  assert.deepEqual(await run(), ["copy", "review", "completed", "toast"]);
});
test("review failure retains the preview and receipt for retry", async () => {
  assert.deepEqual(await run({ result: "error" }), ["copy", "review", "toast"]);
});
test("copy again does not advance the marker twice", async () => {
  assert.deepEqual(await run({ completed: true }), ["copy", "toast"]);
});
test("a superseded receipt requires a freshly prepared preview", async () => {
  assert.deepEqual(await run({ result: "superseded" }), ["copy", "review", "close", "toast"]);
});

test("promo checkbox copies exactly the promo version without extra preparation requests", async () => {
  assert.deepEqual(await run({ showPromoCode: true }), ["copy", "review", "completed", "toast"]);
});

test("promo formatting preserves numbering, totals, and both contact lists", () => {
  const rows = [
    { full_name: "Ali", phone: null, telegram: "@hello_user", promo_code: "ILOVEUZ" },
    { full_name: "Vali", phone: "+998901234567", telegram: null, promo_code: null },
  ];
  const previous = { usernameCount: 10, phoneCount: 20 };
  const normal = formatNewApplications(rows, previous);
  const promo = formatNewApplications(rows, previous, true);
  assert.doesNotMatch(normal.text, /ILOVEUZ/);
  assert.match(promo.text, /11\. @hello_user — Promo kod: ILOVEUZ/);
  assert.match(promo.text, /21\. Vali — \+998901234567 — Promo kod: yo‘q/);
  assert.equal(promo.usernameCount, normal.usernameCount);
  assert.equal(promo.phoneCount, normal.phoneCount);
});


test("export removes repeated usernames across previous and current batches, preserving different usernames and missing usernames", () => {
  const contact = (telegram: string | null) => ({ full_name: "Ali", phone: "+998901234567", telegram });
  const rows = [contact("https://t.me/OLD_user"), contact("@New_user"), contact("t.me/new_USER"), contact("@other_user"), contact(null), contact(null)];
  const unique = uniqueApplicationUsernames(rows, ["@old_USER"]);
  assert.deepEqual(unique, [rows[1], rows[3], rows[4], rows[5]]);
  assert.equal(formatNewApplications(unique, { usernameCount: 5, phoneCount: 0 }).usernameCount, 7);
});

test("all duplicates produce an empty contact list without increasing counters", () => {
  const rows = [{ full_name: "Ali", phone: null, telegram: "@same_user" }];
  const unique = uniqueApplicationUsernames(rows, ["t.me/SAME_USER"]);
  assert.equal(unique.length, 0);
  assert.equal(formatNewApplications(unique, { usernameCount: 9, phoneCount: 2 }).usernameCount, 9);
});


test("copied summaries include duplicate totals in normal and promo versions", () => {
  const previous = { usernameCount: 0, phoneCount: 0 };
  for (const promo of [false, true]) {
    assert.match(formatNewApplications([], previous, promo, 3).text, /\+3 ta takror/);
    assert.doesNotMatch(formatNewApplications([], previous, promo, 0).text, /ta takror/);
  }
});
