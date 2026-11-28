begin;
alter table public.telegram_post_subscribers
  add column approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  add column requested_at timestamptz not null default now(),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users(id) on delete set null;
-- Preserve existing members, including their /stop preference.
update public.telegram_post_subscribers
set approval_status = 'approved', requested_at = coalesce(started_at, created_at);
alter table public.telegram_post_subscribers alter column is_active set default false;
alter table public.telegram_post_subscribers add constraint post_subscriber_approved_active
  check (not is_active or approval_status = 'approved');
create index idx_post_subscriber_approval on public.telegram_post_subscribers(approval_status, requested_at desc);

-- Atomically refresh identity without allowing /start to grant or undo approval.
create or replace function public.request_post_bot_membership(
  p_user_id bigint, p_chat_id bigint, p_username text, p_first_name text,
  p_last_name text, p_language_code text
) returns text language plpgsql security invoker set search_path = public as $$
declare result text;
begin
  insert into public.telegram_post_subscribers as member
    (telegram_user_id, chat_id, username, first_name, last_name, language_code, is_active)
  values (p_user_id, p_chat_id, p_username, p_first_name, p_last_name, p_language_code, false)
  on conflict (telegram_user_id) do update set
    chat_id = excluded.chat_id, username = excluded.username,
    first_name = excluded.first_name, last_name = excluded.last_name,
    language_code = excluded.language_code,
    is_active = (member.approval_status = 'approved'),
    stopped_at = case when member.approval_status = 'approved' then null else member.stopped_at end
  returning approval_status into result;
  return result;
end;
$$;
revoke all on function public.request_post_bot_membership(bigint,bigint,text,text,text,text) from public, anon, authenticated;
grant execute on function public.request_post_bot_membership(bigint,bigint,text,text,text,text) to service_role;
commit;
