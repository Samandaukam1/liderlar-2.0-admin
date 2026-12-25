begin;
set local lock_timeout = '5s';
-- Separate internal review workflow; publication status and ranking stay intact.
create table if not exists public.candidate_ranking_reviews (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending', 'reviewing')),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.candidate_ranking_reviews enable row level security;
revoke all on table public.candidate_ranking_reviews from public, anon, authenticated;
grant select, insert, update on table public.candidate_ranking_reviews to service_role;
comment on table public.candidate_ranking_reviews is 'Internal ranking review state; absent row means pending. Access through permission-checked admin actions only.';
notify pgrst, 'reload schema';
commit;
