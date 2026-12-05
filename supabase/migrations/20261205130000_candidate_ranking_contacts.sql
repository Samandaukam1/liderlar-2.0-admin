-- Bounded contact lookup for candidate ranking exports only.
begin;
create or replace function public.get_candidate_ranking_contacts(p_ids uuid[])
returns table(candidate_id uuid, telegram_username text)
language sql stable security invoker set search_path = pg_catalog, public
as $fn$
  select c.id, coalesce(nullif(btrim(l.telegram_username), ''),
    nullif(btrim(i.telegram_username), ''), nullif(btrim(f.telegram_username), ''))
  from unnest(p_ids[1:500]) requested(id)
  join public.candidates c on c.id = requested.id
  left join public.member_telegram_links l on l.profile_id = c.user_id and l.unlinked_at is null
  left join public.candidate_intakes i on i.id = c.source_intake_id and i.deleted_at is null
  left join lateral (
    select ci.telegram_username from public.candidate_intakes ci
    where ci.candidate_id = c.id and ci.deleted_at is null and nullif(btrim(ci.telegram_username), '') is not null
    order by ci.updated_at desc, ci.id desc limit 1
  ) f on nullif(btrim(i.telegram_username), '') is null and nullif(btrim(l.telegram_username), '') is null
  where c.status = 'published' and c.deleted_at is null;
$fn$;
revoke all on function public.get_candidate_ranking_contacts(uuid[]) from public, anon, authenticated;
grant execute on function public.get_candidate_ranking_contacts(uuid[]) to service_role;
notify pgrst, 'reload schema';
commit;
