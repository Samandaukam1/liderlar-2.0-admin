-- Candidate rankings: bounded database pagination, shared filters and SQL statistics.
-- Additive only: does not change ranking calculations or existing candidate data.
-- service_role only; application permission gates remain mandatory.
begin;
set local lock_timeout = '5s';

create or replace function public.candidate_ranking_name_key(p_text text)
returns text language plpgsql immutable strict parallel safe
set search_path = pg_catalog
as $fn$
declare v text;
begin
  v := lower(normalize(p_text, NFKC));
  v := translate(v, '‘’ʻʼ`´′', '''''''''''''''');
  v := replace(v, 'ё', 'yo');
  v := replace(v, 'ц', 'ts');
  v := replace(v, 'ч', 'ch');
  v := replace(v, 'ш', 'sh');
  v := replace(v, 'щ', 'sh');
  v := replace(v, 'ю', 'yu');
  v := replace(v, 'я', 'ya');
  v := replace(v, 'ў', 'o''');
  v := replace(v, 'ғ', 'g''');
  v := translate(v, 'абвгдежзийклмнопрстуфхъыэқҳь', 'abvgdejziyklmnoprstufx''ieqh');
  v := regexp_replace(normalize(v, NFD), U&'[\0300-\036f]', '', 'g');
  v := replace(v, '''', '');
  v := replace(replace(replace(replace(v, 'kh', 'h'), 'x', 'h'), 'q', 'k'), 'w', 'v');
  v := regexp_replace(v, '(^|[^a-z])dj', '\1j', 'g');
  v := regexp_replace(v, 'iy(?=[aeiou])', 'i', 'g');
  v := regexp_replace(v, '([aeiou])y(?=[ei])', '\1', 'g');
  v := regexp_replace(v, '[^a-z0-9]+', ' ', 'g');
  v := regexp_replace(v, '\mye', 'e', 'g');
  return btrim(regexp_replace(v, '(.)\1+', '\1', 'g'));
end;
$fn$;

create index if not exists idx_candidate_rankings_published_region_date
  on public.candidates(region_id, created_at desc, id)
  where status = 'published' and deleted_at is null;
create index if not exists idx_candidate_rankings_current_overall
  on public.ranking_scores(candidate_id, id desc) include (total_score, position)
  where is_current = true and category = 'overall';

-- Narrow intermediate rows; full candidate cards are hydrated only after LIMIT.
create or replace function public.candidate_rankings_filtered(
  p_q text, p_tokens text[], p_region text, p_min numeric, p_max numeric,
  p_zero boolean, p_from timestamptz, p_until timestamptz
) returns table(id uuid, total_score numeric, "position" integer, created_at timestamptz)
language sql stable security invoker set search_path = pg_catalog, public
as $fn$
  select c.id, coalesce(s.total_score, 0), s.position, c.created_at
  from public.candidates c
  left join lateral (
    select rs.total_score, rs.position from public.ranking_scores rs
    where rs.candidate_id = c.id and rs.category = 'overall' and rs.is_current = true
    order by rs.id desc limit 1
  ) s on true
  where c.status = 'published' and c.deleted_at is null
    and (p_region is null or c.region_id::text = p_region)
    and (p_from is null or c.created_at >= p_from)
    and (p_until is null or c.created_at < p_until)
    and (not coalesce(p_zero, false) or coalesce(s.total_score, 0) = 0)
    and (p_min is null or coalesce(s.total_score, 0) >= p_min)
    and (p_max is null or coalesce(s.total_score, 0) <= p_max)
    and (coalesce(p_q, '') = ''
      or strpos(lower(c.full_name), lower(p_q)) > 0
      or strpos(lower(c.slug), lower(p_q)) > 0
      or (cardinality(p_tokens) > 0 and (
        not exists (select 1 from unnest(p_tokens) token where strpos(public.candidate_ranking_name_key(c.full_name), token) = 0)
        or not exists (select 1 from unnest(p_tokens) token where strpos(public.candidate_ranking_name_key(c.slug), token) = 0)
      )));
$fn$;

create or replace function public.get_candidate_rankings(
  p_q text default '', p_tokens text[] default '{}', p_region text default null,
  p_min numeric default null, p_max numeric default null, p_zero boolean default false,
  p_from timestamptz default null, p_until timestamptz default null,
  p_sort text default 'score_asc', p_date_order text default 'newest',
  p_page integer default 1, p_page_size integer default 20,
  p_include_stats boolean default true
) returns jsonb language plpgsql stable security invoker
set search_path = pg_catalog, public
as $fn$
declare
  v_size integer := greatest(1, least(coalesce(p_page_size, 20), 500));
  v_page integer := greatest(1, least(coalesce(p_page, 1), 1000000));
  v_total bigint;
  v_zero bigint;
  v_average numeric;
  v_result jsonb;
begin
  -- Statistics are omitted for CSV chunks. Never transfer all rows to the app.
  if p_include_stats then
    select count(*), count(*) filter (where f.total_score = 0), coalesce(avg(f.total_score), 0)
      into v_total, v_zero, v_average
    from public.candidate_rankings_filtered(p_q, p_tokens, p_region, p_min, p_max, p_zero, p_from, p_until) f;
    v_page := least(v_page, greatest(1, ceil(v_total::numeric / v_size)::integer));
  end if;

  with page_rows as (
    select f.* from public.candidate_rankings_filtered(p_q, p_tokens, p_region, p_min, p_max, p_zero, p_from, p_until) f
    order by
      case when p_sort = 'score_desc' then f.total_score end desc,
      case when p_sort <> 'score_desc' then f.total_score end asc,
      case when p_date_order = 'oldest' then f.created_at end asc,
      case when p_date_order <> 'oldest' then f.created_at end desc,
      f.id asc
    limit v_size offset ((v_page::bigint - 1) * v_size)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'full_name', c.full_name, 'slug', c.slug, 'avatar_url', c.avatar_url,
    'region_id', c.region_id, 'regions', case when r.id is null then null else jsonb_build_object('name', r.name) end,
    'current_location', c.current_location, 'status', c.status, 'created_at', c.created_at,
    'deleted_at', c.deleted_at, 'total_score', p.total_score, 'position', p.position
  ) order by
      case when p_sort = 'score_desc' then p.total_score end desc,
      case when p_sort <> 'score_desc' then p.total_score end asc,
      case when p_date_order = 'oldest' then p.created_at end asc,
      case when p_date_order <> 'oldest' then p.created_at end desc,
      p.id asc), '[]'::jsonb) into v_result
  from page_rows p join public.candidates c on c.id = p.id
  left join public.regions r on r.id = c.region_id;

  return jsonb_build_object('rows', v_result, 'total', v_total, 'zeroCount', v_zero,
    'average', v_average, 'page', v_page);
end;
$fn$;

revoke all on function public.candidate_ranking_name_key(text) from public, anon, authenticated;
revoke all on function public.candidate_rankings_filtered(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean) from public, anon, authenticated;
grant execute on function public.candidate_ranking_name_key(text) to service_role;
grant execute on function public.candidate_rankings_filtered(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz) to service_role;
grant execute on function public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
