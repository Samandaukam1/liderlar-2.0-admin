begin;
set local lock_timeout = '5s';
create or replace function public.get_candidate_review_counts(
  p_q text default '', p_tokens text[] default '{}',
  p_min_views bigint default null, p_max_views bigint default null
) returns jsonb language sql stable security invoker
set search_path = pg_catalog, public as $fn$
  select jsonb_build_object(
    'pending', count(*) filter (where r.state is null or r.state = 'pending'),
    'reviewing', count(*) filter (where r.state = 'reviewing')
  )
  from public.candidate_rankings_filtered(p_q, p_tokens, null, null, null, false, null, null) f
  left join public.candidate_ranking_reviews r on r.candidate_id = f.id
  where (p_min_views is null and p_max_views is null) or (
    select count(*) from public.profile_views pv where pv.candidate_id = f.id and pv.is_counted = true
  ) between coalesce(p_min_views, 0) and coalesce(p_max_views, 9223372036854775807::bigint);
$fn$;
revoke all on function public.get_candidate_review_counts(text,text[],bigint,bigint) from public, anon, authenticated;
grant execute on function public.get_candidate_review_counts(text,text[],bigint,bigint) to service_role;
notify pgrst, 'reload schema';
commit;
