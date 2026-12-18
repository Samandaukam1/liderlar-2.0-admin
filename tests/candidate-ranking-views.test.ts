import { test } from "node:test";
import assert from "node:assert/strict";
import { attachCandidateProfileViews } from "../src/lib/candidate-ranking-views.ts";

test("one aggregate request enriches the displayed candidates without changing scores, order or input", async () => {
  const rows = [{ id: "b", total_score: 0 }, { id: "a", total_score: 150 }], before = structuredClone(rows);
  let calls = 0;
  const result = await attachCandidateProfileViews(rows, async ids => {
    calls++; assert.deepEqual(ids, ["b", "a"]);
    return { data: [{ id: "a", profile_views: [{ count: 1500 }] }, { id: "b", profile_views: [{ count: 0 }] }], error: null };
  });
  assert.equal(calls, 1); assert.deepEqual(rows, before);
  assert.deepEqual(result.rows, [{ ...rows[0], profile_view_count: 0 }, { ...rows[1], profile_view_count: 1500 }]);
  assert.equal(result.viewCountsUnavailable, false);
});
test("an empty ranking page makes no count request", async () => {
  assert.deepEqual(await attachCandidateProfileViews([], async () => { assert.fail("Unexpected request"); }), { rows: [], viewCountsUnavailable: false });
});
test("missing or invalid counts stay unknown while legitimate zero counts remain zero", async () => {
  const result = await attachCandidateProfileViews([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], async () => ({ data: [
    { id: 'a', profile_views: [{ count: 0 }] }, { id: 'b', profile_views: [{ count: -1 }] }, { id: 'c', profile_views: [] },
  ], error: null }));
  assert.deepEqual(result.rows.map(row => row.profile_view_count), [0, null, null, null]); assert.equal(result.viewCountsUnavailable, true);
});
test("database/network errors retain ranking data and never substitute zero for failure", async () => {
  for (const load of [async () => ({ data: null, error: { message: 'Unavailable' } }), async () => { throw new Error('Network'); }]) {
    const result = await attachCandidateProfileViews([{ id: 'a', total_score: 25 }], load);
    assert.deepEqual(result, { rows: [{ id: 'a', total_score: 25, profile_view_count: null }], viewCountsUnavailable: true });
  }
});
