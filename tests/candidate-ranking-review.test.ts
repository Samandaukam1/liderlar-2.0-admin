import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isCandidateReviewState } from "../src/lib/candidate-review.ts";

test("review workflow accepts exactly the two requested states", () => {
  assert.equal(isCandidateReviewState("pending"), true);
  assert.equal(isCandidateReviewState("reviewing"), true);
  for (const value of ["published", "reviewed", "", null, undefined]) assert.equal(isCandidateReviewState(value), false);
});
const runtime = process.env.PGLITE_MODULE;
test("review migration is additive, rerunnable and restricted to the service role", { skip: !runtime }, async () => {
  const { PGlite } = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create table public.candidates(id uuid primary key, status text);
      insert into public.candidates values ('00000000-0000-4000-8000-000000000001', 'published');`);
    const migration = readFileSync(new URL("../supabase/migrations/20261225120000_candidate_ranking_reviews.sql", import.meta.url), "utf8");
    await db.exec(migration); await db.exec(migration);
    await db.exec(`insert into candidate_ranking_reviews(candidate_id) values ('00000000-0000-4000-8000-000000000001');`);
    assert.deepEqual((await db.query("select state from candidate_ranking_reviews")).rows, [{ state: "pending" }]);
    await assert.rejects(db.exec(`update candidate_ranking_reviews set state='reviewed'`));
    await db.exec(`update candidate_ranking_reviews set state='reviewing'`);
    assert.deepEqual((await db.query("select status from candidates")).rows, [{ status: "published" }]);
    const permissions = await db.query(`select has_table_privilege('anon','candidate_ranking_reviews','select') as anon_read,
      has_table_privilege('authenticated','candidate_ranking_reviews','update') as user_write,
      has_table_privilege('service_role','candidate_ranking_reviews','update') as service_write`);
    assert.deepEqual(permissions.rows, [{ anon_read: false, user_write: false, service_write: true }]);
  } finally { await db.close(); }
});

test("batch selects oldest 50 pending published candidates, then advances after marking those exact IDs", { skip: !runtime }, async () => {
  const { PGlite } = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create table public.candidates(id uuid primary key, full_name text, created_at timestamptz, status text, deleted_at timestamptz);
      create table public.profile_views(candidate_id uuid, is_counted boolean);
      create function public.candidate_rankings_filtered(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz)
      returns table(id uuid) language sql as $$ select c.id from candidates c where status='published' and deleted_at is null and ($1='' or full_name ilike '%' || $1 || '%') $$;
      insert into candidates select ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,
        'Nomzod ' || i, '2026-01-01'::timestamptz + i * interval '1 hour', 'published', null from generate_series(1,72) i;
      update candidates set status='draft' where full_name='Nomzod 1';
      update candidates set deleted_at=now() where full_name='Nomzod 2';
      insert into profile_views select id, true from candidates;
      insert into profile_views select id, false from candidates;`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261225120000_candidate_ranking_reviews.sql", import.meta.url), "utf8"));
    const sql = readFileSync(new URL("../supabase/migrations/20261225121000_candidate_review_batch.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261225122000_candidate_review_counts.sql", import.meta.url), "utf8"));
    const counts = async (q = '', min: number | null = null) => (await db.query("select get_candidate_review_counts($1,'{}',$2,null) as counts",[q,min])).rows[0].counts as { pending: number; reviewing: number };
    assert.deepEqual(await counts(), { pending:70, reviewing:0 });
    const load = async (q = '', min: number | null = null, max: number | null = null) => {
      const result = await db.query("select get_candidate_review_batch($1,'{}',$2,$3) as batch", [q,min,max]);
      return result.rows[0].batch as { id: string; full_name: string; profile_view_count: number }[];
    };
    const first = await load();
    assert.equal(first.length,50); assert.equal(first[0].full_name,'Nomzod 3'); assert.equal(first.at(-1)?.full_name,'Nomzod 52');
    assert.ok(first.every(row => row.profile_view_count === 1));
    // Opening a preview does not write a status.
    assert.deepEqual(await load(), first);
    assert.deepEqual((await db.query("select count(*)::int as count from candidate_ranking_reviews")).rows,[{count:0}]);
    assert.deepEqual(await load('',2),[]);
    assert.deepEqual(await load('',null,0),[]);
    assert.equal((await load('Nomzod 72'))[0].full_name,'Nomzod 72');
    for (const row of first) await db.query("insert into candidate_ranking_reviews(candidate_id,state) values ($1,'reviewing')",[row.id]);
    assert.deepEqual(await counts(), { pending:20, reviewing:50 });
    assert.deepEqual(await counts("Nomzod 72"), { pending:1, reviewing:0 });
    assert.deepEqual(await counts("",2), { pending:0, reviewing:0 });
    const second = await load();
    assert.equal(second.length,20); assert.equal(second[0].full_name,'Nomzod 53');
    assert.ok(second.every(row => !first.some(previous => previous.id === row.id)));
    assert.deepEqual((await db.query("select has_function_privilege('authenticated','get_candidate_review_batch(text,text[],bigint,bigint)','execute') as allowed")).rows,[{allowed:false}]);
  } finally { await db.close(); }
});
