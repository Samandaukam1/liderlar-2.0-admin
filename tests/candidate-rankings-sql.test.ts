import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseCandidateRankingFilters, selectCandidateRankings, type CandidateRankingRow } from "../src/lib/candidate-rankings.ts";
import { candidateRankingRpcParams } from "../src/lib/candidate-rankings-query.ts";
import { nameSkeleton } from "../src/lib/vip/bot-search.ts";

// Optional real-Postgres test, without adding a production dependency:
// PGLITE_MODULE=/tmp/liderlar-sql-test/node_modules/@electric-sql/pglite/dist/index.js node --test tests/candidate-rankings-sql.test.ts
const runtime = process.env.PGLITE_MODULE;
test("PostgreSQL RPC matches existing filters, statistics, search and all pages", { skip: !runtime }, async () => {
  const { PGlite } = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  const migration = readFileSync("supabase/migrations/20261205110000_candidate_rankings_pagination.sql", "utf8");
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table regions (id uuid primary key, name text);
      create table candidates (id uuid primary key, full_name text, slug text, avatar_url text, region_id uuid, current_location text, status text, created_at timestamptz, deleted_at timestamptz);
      create table ranking_scores (id uuid primary key, candidate_id uuid, total_score numeric, position integer, category text, is_current boolean);`);
    await db.exec(migration);
    await db.exec(migration); // rerunning migration must be safe
    await db.exec(`alter table candidates add column user_id uuid, add column source_intake_id uuid;
      create table candidate_intakes (id uuid, candidate_id uuid, telegram_username text, deleted_at timestamptz, updated_at timestamptz);
      create table member_telegram_links (profile_id uuid, telegram_username text, unlinked_at timestamptz);`);
    await db.exec(readFileSync("supabase/migrations/20261205130000_candidate_ranking_contacts.sql", "utf8"));
    const names = ["Саидов Сардорбек", "O‘ktam Gʻofurov", "Muhammad Aliyev", "Джамшид Хуршидов", "Ａｌｉ", "Ёрқин Цой Щербаков", "G`ayrat Qizi", "Élyor", "Yeva Abdullayeva"];
    for (const name of names) {
      const result = await db.query("select public.candidate_ranking_name_key($1) as key", [name]);
      assert.equal(result.rows[0].key, nameSkeleton(name), name);
    }
    const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
    const rows: CandidateRankingRow[] = [];
    for (let i = 1; i <= 1203; i++) {
      rows.push({ id: uid(i), full_name: names[i % names.length], slug: `nomzod-${i}`, avatar_url: null,
        region_id: i % 2 ? uid(9999) : null, regions: i % 2 ? { name: "Toshkent" } : null,
        current_location: null, status: i % 13 ? "published" : "draft", deleted_at: i % 19 ? null : "2026-12-01T10:00:00Z",
        created_at: new Date(Date.parse("2026-12-03T18:59:59Z") + (i % 30) * 3600000).toISOString(),
        total_score: i % 10 ? i % 40 : 0, position: i % 10 ? i : null });
    }
    await db.query("insert into regions values ($1, 'Toshkent')", [uid(9999)]);
    // JSON fixture import keeps setup fast and SQL safely parameterized.
    await db.query(`insert into candidates select id, full_name, slug, avatar_url, region_id, current_location, status, created_at, deleted_at from jsonb_to_recordset($1::jsonb) as x(id uuid, full_name text, slug text, avatar_url text, region_id uuid, current_location text, status text, created_at timestamptz, deleted_at timestamptz)`, [JSON.stringify(rows)]);
    const scores = rows.filter((_, i) => (i + 1) % 10).map((r, i) => ({ ...r, candidate_id: r.id, id: uid(20000 + i) }));
    await db.query(`insert into ranking_scores select id, candidate_id, total_score, position, 'overall', true from jsonb_to_recordset($1::jsonb) as x(id uuid,candidate_id uuid,total_score numeric,position integer)`, [JSON.stringify(scores)]);
    const rpc = async (params: ReturnType<typeof candidateRankingRpcParams>) => {
      const keys = Object.keys(params);
      const sql = `select public.get_candidate_rankings(${keys.map((key, i) => `${key} => $${i + 1}`).join(",")}) as result`;
      const response = await db.query(sql, Object.values(params));
      return response.rows[0].result;
    };
    const cases = [{}, { max: "20" }, { zero: "1" }, { min: "2", max: "12" }, { region: uid(9999) }, { q: "saidov" }, { q: "Саидов" }, { q: "qizi" }, { q: "nomzod-1" }, { from: "2026-12-04", to: "2026-12-04" }, { q: "%" }, { q: "'" }, { min: "1000" }, { min: "20", max: "2" }];
    for (const values of cases) {
      for (const sort of ["score_asc", "score_desc"]) for (const dateOrder of ["newest", "oldest"]) {
        const filters = parseCandidateRankingFilters({ ...values, sort, dateOrder });
        const expected = selectCandidateRankings(rows, filters);
        const actual = await rpc(candidateRankingRpcParams(filters));
        assert.equal(actual.total, expected.total, JSON.stringify(values));
        assert.equal(actual.zeroCount, expected.zeroCount);
        assert.ok(Math.abs(actual.average - expected.average) < 1e-9);
        assert.deepEqual(actual.rows.map((r: CandidateRankingRow) => r.id), expected.rows.slice(0, 20).map(r => r.id));
      }
    }
    const filters = parseCandidateRankingFilters({});
    const expected = selectCandidateRankings(rows, filters);
    const exported: string[] = [];
    for (let page = 1; ; page++) {
      const chunk = await rpc(candidateRankingRpcParams({ ...filters, page }, 500, false));
      assert.equal(chunk.total, null);
      assert.ok(chunk.rows.length <= 500);
      exported.push(...chunk.rows.map((r: CandidateRankingRow) => r.id));
      if (chunk.rows.length < 500) break;
    }
    assert.deepEqual(exported, expected.rows.map(r => r.id));
    assert.equal(new Set(exported).size, exported.length);
    const last = await rpc(candidateRankingRpcParams({ ...filters, page: 1000000 }));
    assert.equal(last.page, Math.ceil(expected.total / 20));
    assert.deepEqual(last.rows.map((r: CandidateRankingRow) => r.id), expected.rows.slice((last.page - 1) * 20).map(r => r.id));
    const denied = await db.query("select has_function_privilege('anon', 'public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean)', 'execute') as allowed");
    assert.equal(denied.rows[0].allowed, false);
    await db.query("update candidates set user_id = $1, source_intake_id = $2 where id = $3", [uid(9000), uid(9001), uid(1)]);
    await db.query("update candidates set source_intake_id = $1 where id = $2", [uid(9002), uid(2)]);
    await db.query("insert into member_telegram_links values ($1, '@current123', null)", [uid(9000)]);
    await db.query("insert into candidate_intakes values ($1,$2,'@old123',null,now()), ($3,$4,'@source123',null,now()), ($5,$6,'@fallback123',null,now())", [uid(9001),uid(1),uid(9002),uid(2),uid(9003),uid(3)]);
    const contacts = await db.query("select * from public.get_candidate_ranking_contacts($1)", [[uid(1), uid(2), uid(3), uid(4), uid(13)]]);
    const usernames = new Map(contacts.rows.map((r: {candidate_id: string; telegram_username: string | null}) => [r.candidate_id, r.telegram_username]));
    assert.equal(usernames.get(uid(1)), '@current123');
    assert.equal(usernames.get(uid(2)), '@source123');
    assert.equal(usernames.get(uid(3)), '@fallback123');
    assert.equal(usernames.get(uid(4)), null);
    assert.equal(usernames.has(uid(13)), false, 'unpublished contacts must not be exported');

  } finally { await db.close(); }
});
