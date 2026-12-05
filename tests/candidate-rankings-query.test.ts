import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCandidateRankingFilters, type CandidateRankingRow } from "../src/lib/candidate-rankings.ts";
import { candidateRankingRpcParams, fetchCandidateRankingPage, fetchCandidateRankingChunk } from "../src/lib/candidate-rankings-query.ts";
import { candidateRankingCsvStream } from "../src/lib/candidate-rankings-export.ts";
import { parseCsv } from "../src/lib/csv.ts";

const filters = parseCandidateRankingFilters({ q: "Саидов", max: "20", from: "2026-12-04", to: "2026-12-04", dateOrder: "oldest", page: "3" });
test("database receives complete filters and full Tashkent day boundaries", () => {
  const params = candidateRankingRpcParams(filters);
  assert.equal(params.p_page_size, 20);
  assert.equal(params.p_page, 3);
  assert.equal(params.p_max, 20);
  assert.equal(params.p_from, "2026-12-03T19:00:00.000Z");
  assert.equal(params.p_until, "2026-12-04T19:00:00.000Z");
  assert.deepEqual(params.p_tokens, ["saidov"]);
  assert.equal(params.p_date_order, "oldest");
});
test("page uses one bounded RPC and returns database page/count without slicing again", async () => {
  let calls = 0;
  const result = await fetchCandidateRankingPage(filters, async params => {
    calls++;
    assert.equal(params.p_page_size, 20);
    assert.equal(params.p_include_stats, true);
    return { data: { rows: [], total: 21, zeroCount: 3, average: 2, page: 2 }, error: null };
  });
  assert.equal(calls, 1);
  assert.equal(result.page, 2);
  assert.equal(result.total, 21);
});
test("CSV chunk keeps filters but ignores browser page and omits repeated stats", async () => {
  await fetchCandidateRankingChunk(filters, 1, async params => {
    assert.equal(params.p_page, 1);
    assert.equal(params.p_page_size, 500);
    assert.equal(params.p_include_stats, false);
    assert.equal(params.p_max, 20);
    return { data: { rows: [] }, error: null };
  });
});
test("database failures propagate instead of becoming an empty successful report", async () => {
  await assert.rejects(fetchCandidateRankingPage(filters, async () => ({ data: null, error: { message: "missing migration" } })), /missing migration/);
  await assert.rejects(candidateRankingCsvStream(async () => { throw new Error("database unavailable"); }), /database unavailable/);
});
const row = (n: number): CandidateRankingRow => ({ id: String(n), full_name: n === 0 ? '=HYPERLINK("x")' : `Nomzod ${n}`, slug: `nomzod-${n}`, avatar_url: null, region_id: null, regions: null, current_location: null, status: "published", created_at: "2026-12-04T10:00:00Z", deleted_at: null, total_score: n, position: n + 1 });
test("stream exports all filtered pages once, with one header and safe CSV cells", async () => {
  const calls: number[] = [];
  const stream = await candidateRankingCsvStream(async page => {
    calls.push(page);
    const from = (page - 1) * 500;
    return Array.from({ length: Math.max(0, Math.min(500, 1201 - from)) }, (_, i) => row(from + i));
  });
  const content = await new Response(stream).text();
  const parsed = parseCsv(content);
  assert.deepEqual(calls, [1, 2, 3]);
  assert.equal(parsed.length, 1202);
  assert.equal(parsed[0][0], "Nomzod");
  assert.equal(parsed[1][0], '\'=HYPERLINK("x")');
  assert.equal(parsed.at(-1)?.[1], "nomzod-1200");
});
test("cancelled export does not keep fetching pages", async () => {
  let calls = 0;
  const stream = await candidateRankingCsvStream(async () => { calls++; return Array.from({ length: 500 }, (_, i) => row(i)); });
  const reader = stream.getReader();
  await reader.read();
  await reader.cancel();
  assert.ok(calls <= 2, "stream must not fetch all pages ahead of consumption");
});
