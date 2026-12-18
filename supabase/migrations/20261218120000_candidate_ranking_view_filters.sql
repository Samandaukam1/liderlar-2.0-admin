-- Additive service-only RPC: view filters and sorting before pagination/export.
-- Existing ranking calculations, candidates, views and legacy RPC stay unchanged.
begin;
set local lock_timeout = '5s';

create or replace function public.get_candidate_rankings_with_views(
  p_q text default '', p_tokens text[] default '{}', p_region text default null,
  p_min numeric default null, p_max numeric default null, p_zero boolean default false,
  p_from timestamptz default null, p_until timestamptz default null,
  p_sort text default 'score_asc', p_date_order text default 'newest',
  p_page integer default 1, p_page_size integer default 20,
  p_include_stats boolean default true,
  p_min_views bigint default null, p_max_views bigint default null,
  p_zero_views boolean default false
) returns jsonb language plpgsql stable security invoker
set search_path = pg_catalog, public
as $fn$
declare
  v_size integer := greatest(1, least(coalesce(p_page_size, 20), 500));
  v_page integer := greatest(1, least(coalesce(p_page, 1), 1000000));
  v_result jsonb;
begin
  with counted as materialized (
    select f.*, (
      select count(*) from public.profile_views pv
      where pv.candidate_id = f.id and pv.is_counted = true
    ) as profile_view_count
    from public.candidate_rankings_filtered(p_q, p_tokens, p_region, p_min, p_max, p_zero, p_from, p_until) f
  ), eligible as materialized (
    select * from counted f
    where (p_min_views is null or f.profile_view_count >= p_min_views)
      and (p_max_views is null or f.profile_view_count <= p_max_views)
      and (not coalesce(p_zero_views, false) or f.profile_view_count = 0)
  ), stats as (
    select count(*) as total, count(*) filter (where total_score = 0) as zero_count,
      coalesce(avg(total_score), 0) as average
    from eligible where p_include_stats
  ), bounds as (
    select case when p_include_stats then least(v_page, greatest(1, ceil(stats.total::numeric / v_size)::integer)) else v_page end as page
    from stats
  ), page_rows as (
    select f.* from eligible f
    order by
      case when p_sort = 'views_desc' then f.profile_view_count end desc,
      case when p_sort = 'views_asc' then f.profile_view_count end asc,
      case when p_sort = 'score_desc' then f.total_score end desc,
      case when p_sort not in ('score_desc', 'views_asc', 'views_desc') then f.total_score end asc,
      case when p_date_order = 'oldest' then f.created_at end asc,
      case when p_date_order <> 'oldest' then f.created_at end desc,
      f.id asc
    limit v_size offset (((select page from bounds)::bigint - 1) * v_size)
  ), cards as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'full_name', c.full_name, 'slug', c.slug, 'avatar_url', c.avatar_url,
      'region_id', c.region_id, 'regions', case when r.id is null then null else jsonb_build_object('name', r.name) end,
      'current_location', c.current_location, 'status', c.status, 'created_at', c.created_at,
      'deleted_at', c.deleted_at, 'total_score', p.total_score, 'position', p.position,
      'profile_view_count', p.profile_view_count
    ) order by
      case when p_sort = 'views_desc' then p.profile_view_count end desc,
      case when p_sort = 'views_asc' then p.profile_view_count end asc,
      case when p_sort = 'score_desc' then p.total_score end desc,
      case when p_sort not in ('score_desc', 'views_asc', 'views_desc') then p.total_score end asc,
      case when p_date_order = 'oldest' then p.created_at end asc,
      case when p_date_order <> 'oldest' then p.created_at end desc,
      p.id asc), '[]'::jsonb) as rows
    from page_rows p join public.candidates c on c.id = p.id
    left join public.regions r on r.id = c.region_id
  )
  select jsonb_build_object('rows', cards.rows,
    'total', case when p_include_stats then stats.total end,
    'zeroCount', case when p_include_stats then stats.zero_count end,
    'average', case when p_include_stats then stats.average end,
    'page', bounds.page)
  into v_result from cards cross join stats cross join bounds;
  return v_result;
end;
$fn$;

revoke all on function public.get_candidate_rankings_with_views(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean,bigint,bigint,boolean) from public, anon, authenticated;
grant execute on function public.get_candidate_rankings_with_views(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean,bigint,bigint,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
