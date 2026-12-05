import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCandidateRankingFilters, selectCandidateRankings, type CandidateRankingRow } from "../src/lib/candidate-rankings.ts";

const row = (id: string, score = 0, extra: Partial<CandidateRankingRow> = {}): CandidateRankingRow => ({
  id, full_name: `Nomzod ${id}`, slug: `nomzod-${id}`, avatar_url: null,
  region_id: "tashkent", regions: { name: "Toshkent" }, current_location: null,
  status: "published", created_at: "2026-12-01T12:00:00Z", deleted_at: null,
  total_score: score, position: score ? 25 : null, ...extra,
});
const filter = (values: Record<string, string> = {}) => parseCandidateRankingFilters(values);

test("default sorts by lowest score across the complete list, breaking ties with newest first", () => {
  const rows = Array.from({ length: 1200 }, (_, i) => row(String(i), 50));
  rows.push(row("low", 0), row("new-low", 0, { created_at: "2026-12-04T10:00:00Z" }));
  const result = selectCandidateRankings(rows, filter());
  assert.deepEqual(result.rows.slice(0, 2).map(r => r.id), ["new-low", "low"]);
  assert.equal(result.total, 1202);
  assert.equal(result.zeroCount, 2);
  assert.equal(result.average, 60000 / 1202);
  assert.equal(result.rows.find(r => r.id === "1")?.position, 25);
  assert.equal(rows[0].id, "0", "does not mutate the source order");
});

test("score and date orders combine independently and preserve global positions", () => {
  const rows = [row("old-low", 10), row("new-low", 10, { created_at: "2026-12-02T12:00:00Z" }), row("high", 30)];
  for (const sort of ["score_asc", "score_desc"]) {
    for (const dateOrder of ["newest", "oldest"]) {
      const result = selectCandidateRankings(rows, filter({ sort, dateOrder }));
      const low = dateOrder === "newest" ? ["new-low", "old-low"] : ["old-low", "new-low"];
      assert.deepEqual(result.rows.map(r => r.id), sort === "score_asc" ? [...low, "high"] : ["high", ...low]);
      assert.equal(result.rows[0].position, 25);
    }
  }
  assert.deepEqual(selectCandidateRankings([row("b", 4), row("a", 4)], filter()).rows.map(r => r.id), ["a", "b"]);
});

test("search, region, status, points and Tashkent dates combine before statistics", () => {
  const rows = [
    row("match", 12.5, { full_name: "Ali Valiyev", created_at: "2026-12-03T19:00:00Z" }),
    row("before", 12.5, { full_name: "Ali Valiyev", created_at: "2026-12-03T18:59:59Z" }),
    row("after", 12.5, { full_name: "Ali Valiyev", created_at: "2026-12-04T19:00:00Z" }),
    row("high", 99, { full_name: "Ali Valiyev" }),
    row("region", 12.5, { full_name: "Ali Valiyev", region_id: "other" }),
    row("draft", 12.5, { full_name: "Ali Valiyev", status: "draft" }),
  ];
  const result = selectCandidateRankings(rows, filter({ q: "ali", region: "tashkent", status: "published", min: "10", max: "20", from: "2026-12-04", to: "2026-12-04" }));
  assert.deepEqual(result.rows.map(r => r.id), ["match"]);
  assert.equal(result.average, 12.5);
  assert.equal(result.total, 1);
});

test("only published, non-deleted candidates appear even with a crafted status parameter", () => {
  const rows = [row("zero"), row("scored", 1), row("draft", 0, { status: "draft" }), row("deleted", 0, { deleted_at: "2026-12-01T10:00:00Z" }), row("archived", 0, { status: "archived", deleted_at: "2026-12-01T10:00:00Z" })];
  const result = selectCandidateRankings(rows, filter({ zero: "1" }));
  assert.deepEqual(result.rows.map(r => r.id), ["zero"]);
  assert.equal(result.rows[0].position, null);
  assert.deepEqual(selectCandidateRankings(rows, filter({ status: "archived", zero: "1" })).rows.map(r => r.id), ["zero"]);
});

test("invalid parameters are safe; empty and contradictory filters produce accurate zero totals", () => {
  const parsed = filter({ sort: "invalid", page: "Infinity", min: "NaN", max: "-2", from: "2026-99-99", to: "2026-02-30", status: "invalid" });
  assert.equal(parsed.sort, "score_asc");
  assert.equal(parsed.page, 1);
  assert.equal(parsed.min, null);
  assert.equal(parsed.max, null);
  assert.equal(parsed.from, "");
  assert.equal(parsed.to, "");
  assert.equal(parsed.dateOrder, "newest");
  const result = selectCandidateRankings([row("a", 5)], filter({ min: "10", max: "2" }));
  assert.equal(result.total, 0);
  assert.equal(result.zeroCount, 0);
  assert.equal(result.average, 0);
});
