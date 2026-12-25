begin;
set local lock_timeout = '5s';
create or replace function public.get_candidate_review_batch(
  p_q text default '', p_tokens text[] default '{}',
  p_min_views bigint default null, p_max_views bigint default null
) returns jsonb language sql stable security invoker
set search_path = pg_catalog, public as $fn$
  select coalesce(jsonb_agg(to_jsonb(batch) order by batch.created_at, batch.id), '[]'::jsonb)
  from (
    select c.id, c.full_name, c.created_at, v.profile_view_count
    from public.candidate_rankings_filtered(p_q, p_tokens, null, null, null, false, null, null) f
    join public.candidates c on c.id = f.id
    left join public.candidate_ranking_reviews r on r.candidate_id = c.id
    cross join lateral (
      select count(*) as profile_view_count from public.profile_views pv
      where pv.candidate_id = c.id and pv.is_counted = true
    ) v
    where (r.state is null or r.state = 'pending')
      and (p_min_views is null or v.profile_view_count >= p_min_views)
      and (p_max_views is null or v.profile_view_count <= p_max_views)
    order by c.created_at asc, c.id asc limit 50
  ) batch;
$fn$;
revoke all on function public.get_candidate_review_batch(text,text[],bigint,bigint) from public, anon, authenticated;
grant execute on function public.get_candidate_review_batch(text,text[],bigint,bigint) to service_role;
notify pgrst, 'reload schema';
commit;
