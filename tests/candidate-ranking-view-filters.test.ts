import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseCandidateRankingFilters, selectCandidateRankings, type CandidateRankingRow } from "../src/lib/candidate-rankings.ts";
import { candidateRankingRpcParams } from "../src/lib/candidate-rankings-query.ts";

test("view count inputs accept non-negative safe integers; legacy score requests stay compatible", () => {
  const legacy = candidateRankingRpcParams(parseCandidateRankingFilters({ min: '2', max: '20' }));
  assert.equal('p_min_views' in legacy, false);
  const filters = parseCandidateRankingFilters({ minViews: '0', maxViews: '15', zeroViews: '1', sort: 'views_desc' });
  assert.equal(filters.minViews, 0); assert.equal(filters.maxViews, 15); assert.equal(filters.zeroViews, true);
  const params = candidateRankingRpcParams(filters); assert.equal(params.p_min_views, 0); assert.equal(params.p_max_views, 15);
  for (const value of ['-1','1.5','Infinity','9007199254740992','abc']) assert.equal(parseCandidateRankingFilters({ minViews: value }).minViews, null);
});
const runtime = process.env.PGLITE_MODULE;
test("view-filter SQL applies global counts before paging and keeps statistics, order, export and permissions correct", { skip: !runtime }, async () => {
  const { PGlite } = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table regions (id uuid primary key, name text);
      create table candidates (id uuid primary key, full_name text, slug text, avatar_url text, region_id uuid, current_location text, status text, created_at timestamptz, deleted_at timestamptz);
      create table ranking_scores (id uuid primary key, candidate_id uuid, total_score numeric, position integer, category text, is_current boolean);
      create table profile_views (candidate_id uuid, is_counted boolean);
      create index counted_views on profile_views(candidate_id) where is_counted;`);
    await db.exec(readFileSync('supabase/migrations/20261205110000_candidate_rankings_pagination.sql','utf8'));
    const sql = readFileSync('supabase/migrations/20261218120000_candidate_ranking_view_filters.sql','utf8');
    await db.exec(sql); await db.exec(sql);
    const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
    const rows: CandidateRankingRow[] = Array.from({ length: 601 }, (_, i) => ({ id: uid(i + 1), full_name: `Nomzod ${i + 1}`, slug: `nomzod-${i + 1}`, avatar_url: null, region_id: null, regions: null, current_location: null,
      status: i % 31 ? 'published' : 'draft', deleted_at: i % 41 ? null : '2026-12-01T00:00:00Z', created_at: new Date(Date.parse('2026-12-01T00:00:00Z')+(i%20)*86400000).toISOString(), total_score: i % 8, position: i + 1, profile_view_count: i % 11 }));
    await db.query(`insert into candidates select id, full_name, slug, avatar_url, region_id, current_location, status, created_at, deleted_at from jsonb_to_recordset($1::jsonb) as x(id uuid, full_name text, slug text, avatar_url text, region_id uuid, current_location text, status text, created_at timestamptz, deleted_at timestamptz)`, [JSON.stringify(rows)]);
    await db.query(`insert into ranking_scores select id,id,total_score,position,'overall',true from jsonb_to_recordset($1::jsonb) as x(id uuid,total_score numeric,position integer)`, [JSON.stringify(rows)]);
    await db.query(`insert into profile_views select id,true from jsonb_to_recordset($1::jsonb) as x(id uuid,profile_view_count integer) cross join lateral generate_series(1,x.profile_view_count)`, [JSON.stringify(rows)]);
    await db.query('insert into profile_views values ($1,false),($1,false)', [rows[1].id]);
    async function rpc(params: ReturnType<typeof candidateRankingRpcParams>) {
      const response = await db.query(`select public.get_candidate_rankings_with_views(${Object.keys(params).map((key,i)=>`${key} => $${i+1}`).join(',')}) as result`, Object.values(params));
      return response.rows[0].result;
    }
    for (const values of [{}, { minViews:'3',maxViews:'7' }, { zeroViews:'1' }, { min:'2',max:'5',minViews:'6' }, { zero:'1',zeroViews:'1' }, { minViews:'20' }, { minViews:'9',maxViews:'2' }, { q:'nomzod 5',maxViews:'4' }]) {
      for (const sort of ['score_asc','score_desc','views_asc','views_desc']) for (const dateOrder of ['newest','oldest']) {
        const filters = parseCandidateRankingFilters({ ...values, sort, dateOrder });
        const expected = selectCandidateRankings(rows,filters), actual = await rpc(candidateRankingRpcParams(filters));
        assert.equal(actual.total,expected.total); assert.equal(actual.zeroCount,expected.zeroCount); assert.ok(Math.abs(actual.average-expected.average)<1e-9);
        assert.deepEqual(actual.rows.map((row: CandidateRankingRow)=>row.id),expected.rows.slice(0,20).map(row=>row.id));
        for (const row of actual.rows) assert.equal(row.profile_view_count,rows.find(item=>item.id===row.id)!.profile_view_count);
      }
    }
    const filters = parseCandidateRankingFilters({ sort:'views_desc' }), expected = selectCandidateRankings(rows,filters);
    const exported: string[] = [];
    for (let page=1; ;page++) { const chunk=await rpc(candidateRankingRpcParams({...filters,page},500,false));assert.equal(chunk.total,null);exported.push(...chunk.rows.map((row: CandidateRankingRow)=>row.id));if(chunk.rows.length<500)break; }
    assert.deepEqual(exported,expected.rows.map(row=>row.id));assert.equal(new Set(exported).size,exported.length);
    const last=await rpc(candidateRankingRpcParams({...filters,page:1000000}));assert.equal(last.page,Math.ceil(expected.total/20));assert.deepEqual(last.rows.map((row: CandidateRankingRow)=>row.id),expected.rows.slice((last.page-1)*20).map(row=>row.id));
    const signature='public.get_candidate_rankings_with_views(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean,bigint,bigint,boolean)';
    for (const role of ['anon','authenticated','service_role']) {const permission=await db.query('select has_function_privilege($1,$2,\'execute\') as allowed',[role,signature]);assert.equal(permission.rows[0].allowed,role==='service_role');}
  } finally { await db.close(); }
});
