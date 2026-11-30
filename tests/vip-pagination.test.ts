import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { SUBSCRIPTION_STATES } from "../src/lib/vip/subscription-rules.ts";

const source = readFileSync("src/app/(admin)/vip/page.tsx", "utf8");
const loader = source.slice(source.indexOf("async function loadVipRows("), source.indexOf("async function loadFlags("));
async function load(page: number, failCount = false, stateFilter = "", search = "") {
  const ranges: number[][] = [];
  const searches: string[] = [];
  const selectedStates: string[] = [];
  const totals: Record<string, number> = { active: 1228, expired: 397, cancelled: 2 };
  const db = { from() {
    let state = "";
    let head = false;
    const query = {
      select(_fields: string, options?: { head?: boolean }) { head = !!options?.head; return query; },
      eq(_field: string, value: string) { state = value; if (!head) selectedStates.push(value); return query; },
      or(filter: string) { searches.push(filter); return query; },
      order() { return query; },
      range(from: number, to: number) { ranges.push([from, to]); return query; },
      then(resolve: (value: unknown) => void) {
        resolve(head ? { count: failCount ? null : totals[state] ?? 0, error: failCount ? { message: "offline" } : null } : { data: [], error: null });
      },
    };
    return query;
  } };
  const compiled = ts.transpile(`${loader}\nreturn loadVipRows;`, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS });
  const fn = new Function("createSupabaseAdminClient", "SUBSCRIPTION_STATES", "PAGE_SIZE", "listRange", "console", compiled)(() => db, SUBSCRIPTION_STATES, 20, (p: number) => [(p - 1) * 20, p * 20 - 1], { error() {} });
  return { result: await fn(page, stateFilter, search), ranges, searches, selectedStates };
}

test("VIP pagination counts all subscriptions beyond 500 and fetches only twenty rows", async () => {
  const { result, ranges } = await load(27);
  assert.equal(result.total, 1627);
  assert.equal(result.counts.active, 1228);
  assert.deepEqual(ranges, [[520, 539]]);
});
test("VIP pagination clamps out-of-range pages to the last page", async () => {
  const { result, ranges } = await load(999);
  assert.equal(result.page, 82);
  assert.deepEqual(ranges, [[1620, 1639]]);
});
test("failed exact counts are reported as failure without loading misleading rows", async () => {
  const { result, ranges } = await load(1, true);
  assert.equal(result.failed, true);
  assert.deepEqual(ranges, []);
});


test("state filters paginate by the selected state count, preserving global counters", async () => {
  const { result, ranges, selectedStates } = await load(999, false, "expired");
  assert.equal(result.total, 1627);
  assert.equal(result.filteredTotal, 397);
  assert.equal(result.page, 20);
  assert.deepEqual(ranges, [[380, 399]]);
  assert.deepEqual(selectedStates, ["expired"]);
});
test("name and username search applies to every exact count and the visible page", async () => {
  const { searches } = await load(1, false, "active", "@ali_user");
  assert.equal(searches.length, 7);
  for (const filter of searches) {
    assert.match(filter, /full_name\.ilike/);
    assert.match(filter, /username\.ilike/);
    assert.doesNotMatch(filter, /@/);
  }
});
