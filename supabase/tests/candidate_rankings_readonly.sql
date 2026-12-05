-- Read-only verification after 20261205110000_candidate_rankings_pagination.sql.
with started as materialized (select clock_timestamp() as t),
result as materialized (
  select public.get_candidate_rankings(p_max => 20) as data, t from started
)
select data->>'total' as filtered_count,
  jsonb_array_length(data->'rows') as returned_rows,
  round((extract(epoch from clock_timestamp() - t) * 1000)::numeric, 2) as database_ms,
  pg_size_pretty(pg_relation_size('public.idx_candidate_rankings_published_region_date')) as candidate_index,
  pg_size_pretty(pg_relation_size('public.idx_candidate_rankings_current_overall')) as score_index,
  pg_size_pretty(pg_relation_size('public.idx_candidate_rankings_published_region_date') + pg_relation_size('public.idx_candidate_rankings_current_overall')) as total_index_size
from result;

select
  has_function_privilege('anon', 'public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean)', 'execute') as anon_allowed,
  has_function_privilege('authenticated', 'public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean)', 'execute') as authenticated_allowed,
  has_function_privilege('service_role', 'public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean)', 'execute') as service_allowed;
