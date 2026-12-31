-- ============================================================
-- Liderlar 3.0 — ruxsatlar, RLS va biznes amallar (RPC)
-- ============================================================

insert into public.role_permissions (role_slug, permission) values
  ('admin', 'encyclopedias.view'),
  ('viewer', 'encyclopedias.view')
on conflict do nothing;

-- ---------- Ruxsat zanjiri ----------

/*
 * Joriy foydalanuvchi shu ruxsatga ega bo'lgan ensiklopediyalar.
 * To'plam qaytaradi: RLS uni har qatorda emas, so'rovda bir marta hisoblaydi.
 *   - platforma super admini — hammasi;
 *   - tashkilot admini — faqat o'zi FAOL admin bo'lganlari;
 *   - to'xtatilgan tashkilotda faqat ko'rish, arxivda hech narsa.
 */
create or replace function public.encyclopedia_ids_with(p_permission text)
returns setof uuid language sql stable security definer set search_path = 'public' as $$
  select e.id from encyclopedias e
  where (select has_permission('encyclopedias.manage'))
     or (p_permission like '%.view' and (select has_permission('encyclopedias.view')))
  union
  select e.id
  from encyclopedia_admins a
  join encyclopedias e on e.id = a.encyclopedia_id
  join profiles p on p.id = a.user_id and p.is_active
  join encyclopedia_role_permissions rp on rp.role_slug = a.role_slug and rp.permission_key = p_permission
  where a.user_id = (select auth.uid()) and a.status = 'active'
    and (e.status in ('draft', 'pending_review', 'active') or (e.status = 'suspended' and p_permission like '%.view'))
$$;

create or replace function public.encyclopedia_can(p_encyclopedia uuid, p_permission text)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select coalesce(auth.role() = 'service_role', false)
    or exists (select 1 from encyclopedia_ids_with(p_permission) as t(id) where t.id = p_encyclopedia)
$$;

create or replace function public.encyclopedia_module_on(p_encyclopedia uuid, p_module text)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select exists (select 1 from encyclopedia_modules m
    where m.encyclopedia_id = p_encyclopedia and m.module_key = p_module and m.state = 'enabled' and m.is_granted)
$$;

/* RPC aktyori: service_role uchun chaqiruvchi beradi, aks holda har doim JWT egasi. */
create or replace function public.encyclopedia_actor(p_actor uuid)
returns uuid language sql stable set search_path = '' as $$
  select case when auth.role() = 'service_role' then p_actor else auth.uid() end
$$;

create or replace function public.encyclopedia_require(p_encyclopedia uuid, p_permission text)
returns void language plpgsql stable security definer set search_path = 'public' as $$
begin
  if p_encyclopedia is null or not encyclopedia_can(p_encyclopedia, p_permission) then
    raise exception 'Ruxsat yo‘q: %', p_permission using errcode = '42501';
  end if;
end;
$$;

create or replace function public.encyclopedia_log(
  p_encyclopedia uuid, p_actor uuid, p_action text, p_entity_type text, p_entity_id text default null, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_kind text := 'system';
begin
  if p_actor is not null then
    v_kind := case
      when exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = p_actor and r.slug = 'super_admin') then 'super_admin'
      when exists (select 1 from encyclopedia_admins a where a.user_id = p_actor and a.encyclopedia_id = p_encyclopedia) then 'org_admin'
      else 'member' end;
  elsif p_details ? 'telegram_id' then v_kind := 'telegram';
  end if;
  insert into encyclopedia_audit_logs (encyclopedia_id, actor_id, actor_kind, action, entity_type, entity_id, details)
  values (p_encyclopedia, p_actor, v_kind, p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- ---------- RLS ----------

do $$
declare t text;
begin
  foreach t in array array['encyclopedia_types','encyclopedia_reserved_slugs','encyclopedias','encyclopedia_private_details',
    'encyclopedia_permissions','encyclopedia_roles','encyclopedia_role_permissions','encyclopedia_admins','encyclopedia_admin_invites',
    'encyclopedia_telegram_links','encyclopedia_module_registry','encyclopedia_modules','encyclopedia_branding',
    'encyclopedia_branding_versions','encyclopedia_preview_tokens','encyclopedia_domains','encyclopedia_onboarding_links',
    'encyclopedia_files','encyclopedia_memberships','encyclopedia_applications','encyclopedia_articles','encyclopedia_events',
    'encyclopedia_certificates','encyclopedia_point_entries','encyclopedia_audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    -- Supabase standart grantlari hammaga hamma narsani beradi; avval yopamiz, keyin kerakligini ochamiz.
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select on public.encyclopedia_types, public.encyclopedia_permissions, public.encyclopedia_roles,
  public.encyclopedia_role_permissions, public.encyclopedia_module_registry to authenticated;

do $$
declare r record;
begin
  -- Ma'lumotnomalar: kirgan har kim o'qiydi, faqat server yozadi.
  for r in select unnest(array['encyclopedia_types','encyclopedia_permissions','encyclopedia_roles','encyclopedia_role_permissions','encyclopedia_module_registry']) t loop
    execute format('drop policy if exists "signed in read" on public.%I', r.t);
    execute format('create policy "signed in read" on public.%I for select to authenticated using (true)', r.t);
  end loop;

  -- Tenant jadvallari: (jadval, ko'rish ruxsati)
  for r in select * from (values
    ('encyclopedia_private_details', 'settings.manage'), ('encyclopedia_admins', 'admins.view'), ('encyclopedia_admin_invites', 'admins.manage'),
    ('encyclopedia_modules', 'dashboard.view'), ('encyclopedia_branding', 'branding.view'), ('encyclopedia_branding_versions', 'branding.view'),
    ('encyclopedia_domains', 'domains.view'), ('encyclopedia_files', 'branding.view'), ('encyclopedia_memberships', 'members.view'),
    ('encyclopedia_applications', 'applications.view'), ('encyclopedia_articles', 'articles.view'), ('encyclopedia_events', 'events.view'),
    ('encyclopedia_certificates', 'certificates.view'), ('encyclopedia_point_entries', 'rankings.view'), ('encyclopedia_audit_logs', 'audit.view')
  ) v(t, perm) loop
    execute format('drop policy if exists "tenant read" on public.%I', r.t);
    execute format('create policy "tenant read" on public.%I for select to authenticated using (encyclopedia_id in (select public.encyclopedia_ids_with(%L)))', r.t, r.perm);
    execute format('grant select on public.%I to authenticated', r.t);
  end loop;
end $$;

drop policy if exists "tenant read" on public.encyclopedias;
create policy "tenant read" on public.encyclopedias for select to authenticated
  using (id in (select public.encyclopedia_ids_with('dashboard.view')));
grant select on public.encyclopedias to authenticated;

-- O'z admin yozuvini har kim ko'radi (panel tanlash uchun).
drop policy if exists "own admin row" on public.encyclopedia_admins;
create policy "own admin row" on public.encyclopedia_admins for select to authenticated using (user_id = (select auth.uid()));
-- O'z a'zoligi va arizasi egasiga ochiq.
drop policy if exists "own membership" on public.encyclopedia_memberships;
create policy "own membership" on public.encyclopedia_memberships for select to authenticated using (profile_id = (select auth.uid()));
drop policy if exists "own application" on public.encyclopedia_applications;
create policy "own application" on public.encyclopedia_applications for select to authenticated using (profile_id = (select auth.uid()));

/*
 * YOZISH: faqat xavfsiz USTUNLAR ochiq. Holat, rol, ball, tasdiq va
 * `encyclopedia_id` ni o'zgartirish yo RPC orqali, yo umuman mumkin emas.
 */
grant update (short_name, region, description, website_url, public_email, public_phone, address, socials) on public.encyclopedias to authenticated;
drop policy if exists "tenant settings" on public.encyclopedias;
create policy "tenant settings" on public.encyclopedias for update to authenticated
  using (id in (select public.encyclopedia_ids_with('settings.manage'))) with check (id in (select public.encyclopedia_ids_with('settings.manage')));

grant update (position_title, faculty, course, study_group, org_bio, achievements) on public.encyclopedia_memberships to authenticated;
drop policy if exists "tenant member edit" on public.encyclopedia_memberships;
create policy "tenant member edit" on public.encyclopedia_memberships for update to authenticated
  using (encyclopedia_id in (select public.encyclopedia_ids_with('members.manage'))) with check (encyclopedia_id in (select public.encyclopedia_ids_with('members.manage')));

grant update (draft, draft_updated_at, draft_updated_by) on public.encyclopedia_branding to authenticated;
drop policy if exists "tenant branding draft" on public.encyclopedia_branding;
create policy "tenant branding draft" on public.encyclopedia_branding for update to authenticated
  using (encyclopedia_id in (select public.encyclopedia_ids_with('branding.manage'))) with check (encyclopedia_id in (select public.encyclopedia_ids_with('branding.manage')));

grant insert (encyclopedia_id, hostname, kind, created_by) on public.encyclopedia_domains to authenticated;
drop policy if exists "tenant domain request" on public.encyclopedia_domains;
create policy "tenant domain request" on public.encyclopedia_domains for insert to authenticated
  with check (kind = 'custom' and status = 'pending' and not is_primary and created_by = (select auth.uid())
    and encyclopedia_id in (select public.encyclopedia_ids_with('domains.manage')));

grant insert (encyclopedia_id, slug, title, excerpt, content, cover_url, author_name, membership_id, status, created_by),
  update (slug, title, excerpt, content, cover_url, author_name, membership_id, status) on public.encyclopedia_articles to authenticated;
drop policy if exists "tenant article insert" on public.encyclopedia_articles;
create policy "tenant article insert" on public.encyclopedia_articles for insert to authenticated with check (
  encyclopedia_id in (select public.encyclopedia_ids_with('articles.manage')) and public.encyclopedia_module_on(encyclopedia_id, 'articles')
  and (status <> 'published' or encyclopedia_id in (select public.encyclopedia_ids_with('articles.publish'))));
drop policy if exists "tenant article update" on public.encyclopedia_articles;
create policy "tenant article update" on public.encyclopedia_articles for update to authenticated
  using (encyclopedia_id in (select public.encyclopedia_ids_with('articles.manage'))
    and (status <> 'published' or encyclopedia_id in (select public.encyclopedia_ids_with('articles.publish'))))
  with check (encyclopedia_id in (select public.encyclopedia_ids_with('articles.manage')) and public.encyclopedia_module_on(encyclopedia_id, 'articles')
    and (status <> 'published' or encyclopedia_id in (select public.encyclopedia_ids_with('articles.publish'))));

grant insert (encyclopedia_id, title, description, location, starts_at, ends_at, cover_url, registration_url, status, created_by),
  update (title, description, location, starts_at, ends_at, cover_url, registration_url, status) on public.encyclopedia_events to authenticated;
drop policy if exists "tenant event insert" on public.encyclopedia_events;
create policy "tenant event insert" on public.encyclopedia_events for insert to authenticated with check (
  encyclopedia_id in (select public.encyclopedia_ids_with('events.manage')) and public.encyclopedia_module_on(encyclopedia_id, 'events'));
drop policy if exists "tenant event update" on public.encyclopedia_events;
create policy "tenant event update" on public.encyclopedia_events for update to authenticated
  using (encyclopedia_id in (select public.encyclopedia_ids_with('events.manage')))
  with check (encyclopedia_id in (select public.encyclopedia_ids_with('events.manage')) and public.encyclopedia_module_on(encyclopedia_id, 'events'));

grant insert (encyclopedia_id, membership_id, title, description, issued_on, created_by), update (status, revoked_reason) on public.encyclopedia_certificates to authenticated;
drop policy if exists "tenant certificate insert" on public.encyclopedia_certificates;
create policy "tenant certificate insert" on public.encyclopedia_certificates for insert to authenticated with check (
  encyclopedia_id in (select public.encyclopedia_ids_with('certificates.manage')) and public.encyclopedia_module_on(encyclopedia_id, 'certificates'));
drop policy if exists "tenant certificate update" on public.encyclopedia_certificates;
create policy "tenant certificate update" on public.encyclopedia_certificates for update to authenticated
  using (encyclopedia_id in (select public.encyclopedia_ids_with('certificates.manage')))
  with check (encyclopedia_id in (select public.encyclopedia_ids_with('certificates.manage')) and public.encyclopedia_module_on(encyclopedia_id, 'certificates'));

grant insert (encyclopedia_id, membership_id, points, reason, created_by) on public.encyclopedia_point_entries to authenticated;
drop policy if exists "tenant points insert" on public.encyclopedia_point_entries;
create policy "tenant points insert" on public.encyclopedia_point_entries for insert to authenticated with check (
  created_by = (select auth.uid()) and encyclopedia_id in (select public.encyclopedia_ids_with('rankings.manage'))
  and public.encyclopedia_module_on(encyclopedia_id, 'rankings'));

-- ---------- Tashkilotni yaratish va holati (faqat platforma) ----------

create or replace function public.encyclopedia_create(p_payload jsonb, p_actor uuid)
returns uuid language plpgsql security definer set search_path = 'public' as $$
declare v_id uuid; v_slug text := lower(btrim(p_payload ->> 'slug'));
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Ruxsat yo‘q' using errcode = '42501'; end if;
  insert into encyclopedias (slug, name, short_name, type_slug, country_code, region, description, website_url, public_email,
    public_phone, address, socials, status, created_by)
  values (v_slug, btrim(p_payload ->> 'name'), btrim(coalesce(nullif(p_payload ->> 'short_name', ''), left(p_payload ->> 'name', 60))),
    p_payload ->> 'type_slug', coalesce(nullif(upper(p_payload ->> 'country_code'), ''), 'UZ'), nullif(p_payload ->> 'region', ''),
    coalesce(p_payload ->> 'description', ''), nullif(p_payload ->> 'website_url', ''), nullif(p_payload ->> 'public_email', ''),
    nullif(p_payload ->> 'public_phone', ''), nullif(p_payload ->> 'address', ''), coalesce(p_payload -> 'socials', '{}'::jsonb),
    case when p_payload ->> 'status' = 'pending_review' then 'pending_review' else 'draft' end, p_actor)
  returning id into v_id;
  insert into encyclopedia_private_details (encyclopedia_id, contact_name, contact_position, contact_email, contact_phone, contact_telegram)
  values (v_id, nullif(p_payload #>> '{contact,name}', ''), nullif(p_payload #>> '{contact,position}', ''),
    nullif(p_payload #>> '{contact,email}', ''), nullif(p_payload #>> '{contact,phone}', ''), nullif(p_payload #>> '{contact,telegram}', ''));
  insert into encyclopedia_branding (encyclopedia_id, draft, draft_updated_by) values (v_id, coalesce(p_payload -> 'branding', '{}'::jsonb), p_actor);
  insert into encyclopedia_modules (encyclopedia_id, module_key, state, is_granted, updated_by)
  select v_id, r.key,
    case when p_payload ? 'modules' and r.availability = 'ready'
      then case when p_payload -> 'modules' ? r.key then 'enabled' else 'disabled' end else r.default_state end,
    r.availability <> 'locked', p_actor
  from encyclopedia_module_registry r;
  perform encyclopedia_log(v_id, p_actor, 'encyclopedia.create', 'encyclopedia', v_id::text, jsonb_build_object('slug', v_slug));
  return v_id;
end;
$$;

create or replace function public.encyclopedia_set_status(p_encyclopedia uuid, p_status text, p_reason text, p_actor uuid)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_old text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Ruxsat yo‘q' using errcode = '42501'; end if;
  select status into v_old from encyclopedias where id = p_encyclopedia for update;
  if v_old is null then raise exception 'Ensiklopediya topilmadi' using errcode = 'P0002'; end if;
  if v_old = p_status then return; end if;
  update encyclopedias set status = p_status, status_reason = nullif(btrim(p_reason), '') where id = p_encyclopedia;
  -- Birinchi faollashtirishda qoralama brend nashr bo'ladi, aks holda sayt standart ko'rinishda ochilardi.
  if p_status = 'active' and exists (select 1 from encyclopedia_branding where encyclopedia_id = p_encyclopedia and published is null) then
    perform encyclopedia_publish_branding(p_encyclopedia, p_actor);
  end if;
  perform encyclopedia_log(p_encyclopedia, p_actor, 'encyclopedia.status', 'encyclopedia', p_encyclopedia::text,
    jsonb_build_object('from', v_old, 'to', p_status, 'reason', p_reason));
end;
$$;

-- ---------- Brendlash ----------

create or replace function public.encyclopedia_publish_branding(p_encyclopedia uuid, p_actor uuid default null)
returns integer language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_version integer; v_draft jsonb;
begin
  perform encyclopedia_require(p_encyclopedia, 'branding.publish');
  select draft, published_version + 1 into v_draft, v_version from encyclopedia_branding where encyclopedia_id = p_encyclopedia for update;
  if v_version is null then raise exception 'Brendlash topilmadi' using errcode = 'P0002'; end if;
  insert into encyclopedia_branding_versions (encyclopedia_id, version, config, published_by) values (p_encyclopedia, v_version, v_draft, v_actor);
  update encyclopedia_branding set published = v_draft, published_version = v_version, published_at = now(), published_by = v_actor
  where encyclopedia_id = p_encyclopedia;
  perform encyclopedia_log(p_encyclopedia, v_actor, 'branding.publish', 'branding', v_version::text);
  return v_version;
end;
$$;

/* Eski nashr YANGI versiya bo'lib qaytadi — tarix hech qachon qayta yozilmaydi. */
create or replace function public.encyclopedia_restore_branding(p_encyclopedia uuid, p_version integer, p_actor uuid default null)
returns integer language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_config jsonb; v_version integer;
begin
  perform encyclopedia_require(p_encyclopedia, 'branding.publish');
  select config into v_config from encyclopedia_branding_versions where encyclopedia_id = p_encyclopedia and version = p_version;
  if v_config is null then raise exception 'Bunday versiya yo‘q' using errcode = 'P0002'; end if;
  select published_version + 1 into v_version from encyclopedia_branding where encyclopedia_id = p_encyclopedia for update;
  insert into encyclopedia_branding_versions (encyclopedia_id, version, config, restored_from, published_by)
  values (p_encyclopedia, v_version, v_config, p_version, v_actor);
  update encyclopedia_branding set draft = v_config, draft_updated_at = now(), draft_updated_by = v_actor,
    published = v_config, published_version = v_version, published_at = now(), published_by = v_actor
  where encyclopedia_id = p_encyclopedia;
  perform encyclopedia_log(p_encyclopedia, v_actor, 'branding.restore', 'branding', v_version::text, jsonb_build_object('from_version', p_version));
  return v_version;
end;
$$;

-- ---------- Modullar ----------

create or replace function public.encyclopedia_set_module(p_encyclopedia uuid, p_module text, p_state text, p_actor uuid default null)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_old record;
begin
  perform encyclopedia_require(p_encyclopedia, 'modules.manage');
  select * into v_old from encyclopedia_modules where encyclopedia_id = p_encyclopedia and module_key = p_module for update;
  if v_old.module_key is null then raise exception 'Modul topilmadi' using errcode = 'P0002'; end if;
  if not v_old.is_granted and p_state <> 'disabled' then
    raise exception 'Bu modul tashkilotga ochilmagan' using errcode = '42501';
  end if;
  update encyclopedia_modules set state = p_state, updated_by = v_actor where encyclopedia_id = p_encyclopedia and module_key = p_module;
  perform encyclopedia_log(p_encyclopedia, v_actor, 'module.state', 'module', p_module, jsonb_build_object('from', v_old.state, 'to', p_state));
end;
$$;

-- ---------- Shaxs qoidalari ----------

/*
 * Profil tashkilot saytida ko'rinishi mumkinmi. Liderlar.uz profili o'sha yerda
 * nashrdan olinsa yoki arxivlansa, tashkilot saytlaridan ham shu zahoti yo'qoladi;
 * tashkilotning O'ZI yaratgan profili esa Liderlar.uz da qoralama bo'lib turadi.
 */
create or replace function public.encyclopedia_candidate_visible(p_status text, p_deleted_at timestamptz, p_origin uuid)
returns boolean language sql immutable as $$
  select p_deleted_at is null and (p_status = 'published' or p_origin <> public.primary_encyclopedia_id())
$$;

/*
 * Voyaga yetmaganlik faqat belgi katagiga ishonib qolmaydi. Aniq sana bo'lmasa
 * va yil chegarada bo'lsa, odam voyaga yetmagan deb olinadi.
 */
create or replace function public.encyclopedia_is_minor(p_birth_date date, p_birth_year text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(case when p_birth_date is not null then p_birth_date > (current_date - interval '18 years')::date
    else substring(p_birth_year from '(?:19|20)[0-9]{2}')::integer >= extract(year from current_date)::integer - 18 end, false)
$$;

-- ---------- Administratorlar ----------

/* Aktyorning shu tashkilotdagi darajasi. Platforma super admini hammadan yuqori. */
create or replace function public.encyclopedia_actor_rank(p_encyclopedia uuid)
returns integer language sql stable security definer set search_path = 'public' as $$
  select case when auth.role() = 'service_role' or has_permission('encyclopedias.manage') then 1000
    else coalesce((select r.rank from encyclopedia_admins a join encyclopedia_roles r on r.slug = a.role_slug
      where a.encyclopedia_id = p_encyclopedia and a.user_id = auth.uid() and a.status = 'active'), 0) end
$$;

create or replace function public.encyclopedia_invite_admin(
  p_encyclopedia uuid, p_email text, p_role text, p_token_hash text, p_expires_at timestamptz, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_rank integer; v_id uuid; v_email text := lower(btrim(p_email));
begin
  perform encyclopedia_require(p_encyclopedia, 'admins.manage');
  select rank into v_rank from encyclopedia_roles where slug = p_role;
  if v_rank is null then raise exception 'Rol topilmadi' using errcode = 'P0002'; end if;
  if v_rank >= encyclopedia_actor_rank(p_encyclopedia) then
    raise exception 'O‘zingizga teng yoki yuqori rolni bera olmaysiz' using errcode = '42501';
  end if;
  if p_expires_at > now() + interval '14 days' then raise exception 'Taklif muddati 14 kundan oshmasin' using errcode = '22023'; end if;
  update encyclopedia_admin_invites set revoked_at = now()
  where encyclopedia_id = p_encyclopedia and email = v_email and accepted_at is null and revoked_at is null;
  insert into encyclopedia_admin_invites (encyclopedia_id, email, role_slug, token_hash, expires_at, created_by)
  values (p_encyclopedia, v_email, p_role, p_token_hash, p_expires_at, v_actor) returning id into v_id;
  perform encyclopedia_log(p_encyclopedia, v_actor, 'admin.invite', 'admin_invite', v_id::text, jsonb_build_object('role', p_role));
  return v_id;
end;
$$;

create or replace function public.encyclopedia_revoke_invite(p_invite uuid, p_actor uuid default null)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_enc uuid;
begin
  select encyclopedia_id into v_enc from encyclopedia_admin_invites where id = p_invite;
  perform encyclopedia_require(v_enc, 'admins.manage');
  update encyclopedia_admin_invites set revoked_at = now() where id = p_invite and accepted_at is null and revoked_at is null;
  perform encyclopedia_log(v_enc, v_actor, 'admin.invite_revoke', 'admin_invite', p_invite::text);
end;
$$;

/* Taklifni faqat AYNAN o'sha email bilan kirgan odam qabul qiladi. */
create or replace function public.encyclopedia_accept_invite(p_token_hash text)
returns text language plpgsql security definer set search_path = 'public' as $$
declare v_invite record; v_admin record; v_uid uuid := auth.uid(); v_email text; v_slug text; v_rank integer;
begin
  if v_uid is null then raise exception 'Avval akkauntingizga kiring' using errcode = '42501'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;
  select * into v_invite from encyclopedia_admin_invites where token_hash = p_token_hash for update;
  if v_invite.id is null or v_invite.revoked_at is not null or v_invite.expires_at < now() then
    raise exception 'Taklif yaroqsiz yoki muddati tugagan' using errcode = '22023';
  end if;
  select slug into v_slug from encyclopedias where id = v_invite.encyclopedia_id and status <> 'archived';
  if v_slug is null then raise exception 'Ensiklopediya topilmadi' using errcode = 'P0002'; end if;
  if v_email is distinct from v_invite.email then
    raise exception 'Taklif boshqa email uchun berilgan' using errcode = '42501';
  end if;
  if v_invite.accepted_at is not null then
    if v_invite.accepted_by = v_uid then return v_slug; end if;
    raise exception 'Taklif allaqachon ishlatilgan' using errcode = '22023';
  end if;
  -- Taklif bergan odam HOZIR ham shu rolni bera oladimi: ruxsati olingan adminning eski taklifi ishlamaydi.
  select rank into v_rank from encyclopedia_roles where slug = v_invite.role_slug;
  if not exists (
      select 1 from user_roles ur join roles r on r.id = ur.role_id join role_permissions rp on rp.role_slug = r.slug join profiles p on p.id = ur.user_id
      where ur.user_id = v_invite.created_by and p.is_active and rp.permission in ('encyclopedias.manage', '*'))
    and not exists (
      select 1 from encyclopedia_admins a join encyclopedia_roles r on r.slug = a.role_slug join profiles p on p.id = a.user_id
        join encyclopedia_role_permissions rp on rp.role_slug = a.role_slug and rp.permission_key = 'admins.manage'
      where a.encyclopedia_id = v_invite.encyclopedia_id and a.user_id = v_invite.created_by and a.status = 'active' and p.is_active and r.rank > v_rank) then
    raise exception 'Taklif bekor qilingan: uni bergan administratorda bu huquq qolmagan' using errcode = '22023';
  end if;
  select a.id, a.status, a.updated_at, r.rank into v_admin from encyclopedia_admins a join encyclopedia_roles r on r.slug = a.role_slug
    where a.encyclopedia_id = v_invite.encyclopedia_id and a.user_id = v_uid for update of a;
  if v_admin.status = 'disabled' and v_admin.updated_at > v_invite.created_at then
    raise exception 'Bu taklif huquqingiz to‘xtatilishidan oldin berilgan. Yangi taklif so‘rang' using errcode = '22023';
  end if;
  -- Amaldagi yuqoriroq rol taklif bilan pasaymaydi.
  if v_admin.status is distinct from 'active' or v_admin.rank < v_rank then
    insert into encyclopedia_admins (encyclopedia_id, user_id, role_slug, created_by)
    values (v_invite.encyclopedia_id, v_uid, v_invite.role_slug, v_invite.created_by)
    on conflict (encyclopedia_id, user_id) do update set role_slug = excluded.role_slug, status = 'active';
  end if;
  update encyclopedia_admin_invites set accepted_at = now(), accepted_by = v_uid where id = v_invite.id;
  perform encyclopedia_log(v_invite.encyclopedia_id, v_uid, 'admin.accept', 'admin', v_uid::text, jsonb_build_object('role', v_invite.role_slug));
  return v_slug;
end;
$$;

create or replace function public.encyclopedia_update_admin(p_admin uuid, p_role text, p_status text, p_actor uuid default null)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_row record; v_new_rank integer; v_my_rank integer;
begin
  select a.*, r.rank into v_row from encyclopedia_admins a join encyclopedia_roles r on r.slug = a.role_slug where a.id = p_admin for update of a;
  if v_row.id is null then raise exception 'Administrator topilmadi' using errcode = 'P0002'; end if;
  perform encyclopedia_require(v_row.encyclopedia_id, 'admins.manage');
  v_my_rank := encyclopedia_actor_rank(v_row.encyclopedia_id);
  select rank into v_new_rank from encyclopedia_roles where slug = p_role;
  if v_new_rank is null then raise exception 'Rol topilmadi' using errcode = 'P0002'; end if;
  if v_row.user_id = v_actor and v_my_rank < 1000 then raise exception 'O‘z rolingizni o‘zgartira olmaysiz' using errcode = '42501'; end if;
  if v_row.rank >= v_my_rank or v_new_rank >= v_my_rank then
    raise exception 'O‘zingizga teng yoki yuqori rolni boshqara olmaysiz' using errcode = '42501';
  end if;
  update encyclopedia_admins set role_slug = p_role, status = p_status,
    telegram_id = case when p_status = 'active' then telegram_id end where id = p_admin;
  -- To'xtatilgan admin qaytib kiradigan yoki yangi darajasidan yuqori odam olib kiradigan taklif qolmaydi.
  update encyclopedia_admin_invites i set revoked_at = now()
  where i.encyclopedia_id = v_row.encyclopedia_id and i.accepted_at is null and i.revoked_at is null
    and ((i.created_by = v_row.user_id and (p_status <> 'active' or (select r.rank from encyclopedia_roles r where r.slug = i.role_slug) >= v_new_rank))
      or (p_status <> 'active' and i.email = (select lower(u.email) from auth.users u where u.id = v_row.user_id)));
  perform encyclopedia_log(v_row.encyclopedia_id, v_actor, 'admin.update', 'admin', v_row.user_id::text,
    jsonb_build_object('role_from', v_row.role_slug, 'role_to', p_role, 'status', p_status));
end;
$$;

create or replace function public.encyclopedia_link_telegram(p_token_hash text, p_telegram_id bigint, p_username text)
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare v_link record; v_admin record;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Ruxsat yo‘q' using errcode = '42501'; end if;
  select * into v_link from encyclopedia_telegram_links where token_hash = p_token_hash for update;
  if v_link.token_hash is null or v_link.consumed_at is not null or v_link.expires_at < now() then return jsonb_build_object('ok', false); end if;
  select a.id, a.encyclopedia_id, a.user_id, a.status, e.name into v_admin
  from encyclopedia_admins a join encyclopedias e on e.id = a.encyclopedia_id where a.id = v_link.admin_id;
  if v_admin.status is distinct from 'active' then return jsonb_build_object('ok', false); end if;
  update encyclopedia_admins set telegram_id = null where encyclopedia_id = v_admin.encyclopedia_id and telegram_id = p_telegram_id and id <> v_admin.id;
  update encyclopedia_admins set telegram_id = p_telegram_id, telegram_username = left(p_username, 64), telegram_linked_at = now() where id = v_admin.id;
  update encyclopedia_telegram_links set consumed_at = now() where token_hash = p_token_hash;
  perform encyclopedia_log(v_admin.encyclopedia_id, v_admin.user_id, 'admin.telegram_link', 'admin', v_admin.user_id::text);
  return jsonb_build_object('ok', true, 'name', v_admin.name);
end;
$$;

/* Bot: shu Telegram ID qaysi tashkilotlarda, qaysi ruxsat bilan FAOL admin. */
create or replace function public.encyclopedia_telegram_scopes(p_telegram_id bigint, p_permission text)
returns table (encyclopedia_id uuid, slug text, name text, user_id uuid)
language sql stable security definer set search_path = 'public' as $$
  select e.id, e.slug, e.name, a.user_id
  from encyclopedia_admins a
  join encyclopedias e on e.id = a.encyclopedia_id and e.status = 'active'
  join profiles p on p.id = a.user_id and p.is_active
  join encyclopedia_role_permissions rp on rp.role_slug = a.role_slug and rp.permission_key = p_permission
  where auth.role() = 'service_role' and a.telegram_id = p_telegram_id and a.status = 'active'
    and (p_permission not like 'applications.%' or encyclopedia_module_on(e.id, 'applications'))
  order by e.name
$$;

-- ---------- Arizalar va a'zolik ----------

create or replace function public.encyclopedia_apply(p_encyclopedia uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = 'public' as $$
declare v_uid uuid := auth.uid(); v_profile record; v_candidate record; v_member record; v_id uuid; v_minor boolean;
begin
  if v_uid is null then raise exception 'Avval akkauntingizga kiring' using errcode = '42501'; end if;
  select * into v_profile from profiles where id = v_uid and is_active;
  if v_profile.id is null then raise exception 'Akkaunt faol emas' using errcode = '42501'; end if;
  if not exists (select 1 from encyclopedias where id = p_encyclopedia and status = 'active' and not is_primary)
     or not encyclopedia_module_on(p_encyclopedia, 'applications') then
    raise exception 'Bu ensiklopediya hozir ariza qabul qilmayapti' using errcode = '22023';
  end if;
  if coalesce((p_payload ->> 'consent')::boolean, false) is not true then raise exception 'Rozilik berilishi shart' using errcode = '22023'; end if;
  -- Bitta akkaunt = bitta profil: nashr etilgani, keyin eng eskisi.
  select id, full_name, birth_date, birth_year into v_candidate from candidates where user_id = v_uid and deleted_at is null
    order by (status = 'published') desc, created_at limit 1;
  v_minor := coalesce((p_payload ->> 'is_minor')::boolean, false);
  if not v_minor and encyclopedia_is_minor(v_candidate.birth_date, v_candidate.birth_year) then
    raise exception 'Profilingizdagi tug‘ilgan yilga ko‘ra siz 18 yoshga to‘lmagansiz. “Men 18 yoshga to‘lmaganman” katagini belgilab, ota-ona yoki vasiy ma’lumotini kiriting' using errcode = '22023';
  end if;
  if v_minor and (nullif(btrim(p_payload ->> 'guardian_name'), '') is null or coalesce((p_payload ->> 'guardian_consent')::boolean, false) is not true) then
    raise exception 'Voyaga yetmagan arizachi uchun ota-ona yoki vasiy roziligi shart' using errcode = '22023';
  end if;
  select * into v_member from encyclopedia_memberships where encyclopedia_id = p_encyclopedia
    and (profile_id = v_uid or (v_candidate.id is not null and candidate_id = v_candidate.id)) limit 1;
  if v_member.status in ('approved', 'suspended') then raise exception 'Siz allaqachon a’zosiz' using errcode = '23505'; end if;
  select id into v_id from encyclopedia_applications where encyclopedia_id = p_encyclopedia and profile_id = v_uid and status in ('submitted', 'needs_info') limit 1;
  if v_id is not null then raise exception 'Arizangiz allaqachon ko‘rib chiqilmoqda' using errcode = '23505'; end if;
  if (select count(*) from encyclopedia_applications where profile_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Bir kunda 10 tadan ortiq ariza yuborib bo‘lmaydi' using errcode = '54000';
  end if;
  insert into encyclopedia_applications (encyclopedia_id, source, status, candidate_id, profile_id, full_name, position_title, faculty, course,
    study_group, message, contact_phone, contact_telegram, consent_at, is_minor, guardian_name, guardian_phone, guardian_consent_at, submitted_at, created_by)
  values (p_encyclopedia, 'cabinet', 'submitted', v_candidate.id, v_uid, coalesce(v_candidate.full_name, v_profile.full_name),
    nullif(btrim(p_payload ->> 'position_title'), ''), nullif(btrim(p_payload ->> 'faculty'), ''), nullif(btrim(p_payload ->> 'course'), ''),
    nullif(btrim(p_payload ->> 'study_group'), ''), nullif(btrim(p_payload ->> 'message'), ''), nullif(btrim(p_payload ->> 'contact_phone'), ''),
    nullif(btrim(p_payload ->> 'contact_telegram'), ''), now(), v_minor, case when v_minor then nullif(btrim(p_payload ->> 'guardian_name'), '') end,
    case when v_minor then nullif(btrim(p_payload ->> 'guardian_phone'), '') end, case when v_minor then now() end, now(), v_uid)
  returning id into v_id;
  perform encyclopedia_log(p_encyclopedia, v_uid, 'application.submit', 'application', v_id::text, jsonb_build_object('source', 'cabinet'));
  return v_id;
end;
$$;

create or replace function public.encyclopedia_withdraw_application(p_application uuid)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_enc uuid;
begin
  update encyclopedia_applications set status = 'withdrawn' where id = p_application and profile_id = auth.uid() and status in ('submitted', 'needs_info')
  returning encyclopedia_id into v_enc;
  if v_enc is null then raise exception 'Ariza topilmadi' using errcode = 'P0002'; end if;
  perform encyclopedia_log(v_enc, auth.uid(), 'application.withdraw', 'application', p_application::text);
end;
$$;

/* Tenant saytidagi ochiq forma (akkauntsiz). Faqat server chaqiradi: IP bo'yicha limit o'sha yerda. */
create or replace function public.encyclopedia_submit_site_form(p_encyclopedia uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare v_id uuid; v_phone text := regexp_replace(coalesce(p_payload ->> 'contact_phone', ''), '[^0-9+]', '', 'g'); v_minor boolean;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Ruxsat yo‘q' using errcode = '42501'; end if;
  if not exists (select 1 from encyclopedias where id = p_encyclopedia and status = 'active' and not is_primary)
     or not encyclopedia_module_on(p_encyclopedia, 'applications') then
    raise exception 'Bu ensiklopediya hozir ariza qabul qilmayapti' using errcode = '22023';
  end if;
  if v_phone !~ '^\+?[0-9]{9,15}$' then raise exception 'Telefon raqami noto‘g‘ri' using errcode = '22023'; end if;
  if coalesce((p_payload ->> 'consent')::boolean, false) is not true then raise exception 'Rozilik berilishi shart' using errcode = '22023'; end if;
  v_minor := coalesce((p_payload ->> 'is_minor')::boolean, false);
  if v_minor and (nullif(btrim(p_payload ->> 'guardian_name'), '') is null or coalesce((p_payload ->> 'guardian_consent')::boolean, false) is not true) then
    raise exception 'Voyaga yetmagan arizachi uchun ota-ona yoki vasiy roziligi shart' using errcode = '22023';
  end if;
  insert into encyclopedia_applications (encyclopedia_id, source, status, full_name, position_title, faculty, course, study_group, message,
    contact_phone, contact_telegram, consent_at, is_minor, guardian_name, guardian_phone, guardian_consent_at, submitted_at)
  values (p_encyclopedia, 'site_form', 'submitted', btrim(p_payload ->> 'full_name'), nullif(btrim(p_payload ->> 'position_title'), ''),
    nullif(btrim(p_payload ->> 'faculty'), ''), nullif(btrim(p_payload ->> 'course'), ''), nullif(btrim(p_payload ->> 'study_group'), ''),
    nullif(btrim(p_payload ->> 'message'), ''), v_phone, nullif(btrim(p_payload ->> 'contact_telegram'), ''), now(), v_minor,
    case when v_minor then nullif(btrim(p_payload ->> 'guardian_name'), '') end, case when v_minor then nullif(btrim(p_payload ->> 'guardian_phone'), '') end,
    case when v_minor then now() end, now())
  on conflict (encyclopedia_id, contact_phone) where source = 'site_form' and contact_phone is not null and status in ('submitted', 'needs_info')
  do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  perform encyclopedia_log(p_encyclopedia, null, 'application.submit', 'application', v_id::text, jsonb_build_object('source', 'site_form'));
  return jsonb_build_object('ok', true, 'duplicate', false, 'id', v_id);
end;
$$;

/*
 * Arizani hal qilish. IDEMPOTENT: bir ariza ikki marta tasdiqlansa ham
 * bitta a'zolik bo'ladi (qator qulfi + (tenant, shaxs) unique indekslari).
 */
create or replace function public.encyclopedia_review_application(
  p_application uuid, p_decision text, p_note text default null, p_publish boolean default false, p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare
  v_actor uuid := encyclopedia_actor(p_actor); v_app record; v_enc record; v_person record; v_candidate uuid; v_profile uuid; v_member uuid; v_created boolean := false;
begin
  select * into v_app from encyclopedia_applications where id = p_application for update;
  if v_app.id is null then raise exception 'Ariza topilmadi' using errcode = 'P0002'; end if;
  perform encyclopedia_require(v_app.encyclopedia_id, 'applications.review');
  select * into v_enc from encyclopedias where id = v_app.encyclopedia_id;

  if p_decision in ('rejected', 'needs_info') then
    if v_app.status = 'approved' then raise exception 'Tasdiqlangan arizani rad etib bo‘lmaydi — a’zolik holatini o‘zgartiring' using errcode = '22023'; end if;
    -- Arizachi qaytarib olgan ariza qayta ochilmaydi: u roziligini ham qaytarib olgan.
    if v_app.status not in ('submitted', 'needs_info', 'rejected') then raise exception 'Bu ariza yuborilmagan yoki arizachi uni qaytarib olgan' using errcode = '22023'; end if;
    update encyclopedia_applications set status = p_decision, review_note = nullif(btrim(p_note), ''), reviewed_by = v_actor, reviewed_at = now() where id = v_app.id;
    perform encyclopedia_log(v_app.encyclopedia_id, v_actor, 'application.' || p_decision, 'application', v_app.id::text);
    return jsonb_build_object('ok', true, 'status', p_decision);
  elsif p_decision <> 'approved' then raise exception 'Noto‘g‘ri qaror' using errcode = '22023';
  end if;

  if v_app.status = 'approved' then
    return jsonb_build_object('ok', true, 'status', 'approved', 'membership_id', v_app.membership_id, 'already', true);
  end if;
  if v_enc.status <> 'active' then raise exception 'Ensiklopediya faol emas' using errcode = '22023'; end if;
  if v_app.status not in ('submitted', 'needs_info') then raise exception 'Bu holatdagi arizani tasdiqlab bo‘lmaydi' using errcode = '22023'; end if;
  if v_app.consent_at is null then raise exception 'Arizachi roziligi yo‘q' using errcode = '22023'; end if;
  if p_publish then perform encyclopedia_require(v_app.encyclopedia_id, 'members.publish'); end if;

  v_candidate := coalesce(v_app.candidate_id, (select i.candidate_id from candidate_intakes i where i.id = v_app.intake_id and i.encyclopedia_id = v_app.encyclopedia_id));
  v_profile := v_app.profile_id;
  if v_candidate is null and v_profile is null then
    raise exception 'Avval nomzod anketasi to‘ldirilib, profil yaratilishi kerak' using errcode = '22023';
  end if;
  select c.* into v_person from candidates c where c.id = v_candidate;
  if v_app.guardian_consent_at is null and (v_app.is_minor or encyclopedia_is_minor(v_person.birth_date, v_person.birth_year)) then
    raise exception 'Arizachi 18 yoshga to‘lmagan, ota-ona yoki vasiy roziligi esa yo‘q. “Ma’lumot so‘rash” orqali rozilikni so‘rang' using errcode = '22023';
  end if;
  if p_publish and v_candidate is not null and not encyclopedia_candidate_visible(v_person.status, v_person.deleted_at, v_person.origin_encyclopedia_id) then
    raise exception 'Bu profil Liderlar.uz da nashr qilinmagan. Arizani nashrsiz tasdiqlang' using errcode = '22023';
  end if;
  if v_profile is null then select p.id into v_profile from profiles p where p.id = v_person.user_id; end if;

  select id into v_member from encyclopedia_memberships where encyclopedia_id = v_app.encyclopedia_id
    and ((v_candidate is not null and candidate_id = v_candidate) or (v_profile is not null and profile_id = v_profile))
    order by (candidate_id = v_candidate) desc nulls last limit 1 for update;
  if v_member is null then
    insert into encyclopedia_memberships (encyclopedia_id, candidate_id, profile_id, status, position_title, faculty, course, study_group, source, joined_at, created_by)
    values (v_app.encyclopedia_id, v_candidate, v_profile, 'approved', v_app.position_title, v_app.faculty, v_app.course, v_app.study_group,
      case when v_app.source in ('panel_link', 'telegram_link') then 'intake' when v_app.source = 'cabinet' then 'cabinet' else 'admin' end, now(), v_actor)
    returning id into v_member;
    v_created := true;
  else
    update encyclopedia_memberships set status = 'approved', status_reason = null, left_at = null, joined_at = coalesce(joined_at, now()),
      candidate_id = coalesce(candidate_id, v_candidate), profile_id = coalesce(profile_id, v_profile),
      position_title = coalesce(position_title, v_app.position_title), faculty = coalesce(faculty, v_app.faculty),
      course = coalesce(course, v_app.course), study_group = coalesce(study_group, v_app.study_group) where id = v_member;
  end if;
  if p_publish and v_candidate is not null then
    update encyclopedia_memberships set is_published = true, published_at = coalesce(published_at, now()) where id = v_member;
  end if;
  update encyclopedia_applications set status = 'approved', membership_id = v_member, candidate_id = coalesce(candidate_id, v_candidate),
    review_note = nullif(btrim(p_note), ''), reviewed_by = v_actor, reviewed_at = now() where id = v_app.id;
  perform encyclopedia_log(v_app.encyclopedia_id, v_actor, 'application.approved', 'application', v_app.id::text,
    jsonb_build_object('membership_id', v_member, 'published', p_publish and v_candidate is not null));
  return jsonb_build_object('ok', true, 'status', 'approved', 'membership_id', v_member, 'created', v_created, 'already', false);
end;
$$;

create or replace function public.encyclopedia_set_membership(
  p_membership uuid, p_status text, p_publish boolean, p_reason text default null, p_actor uuid default null)
returns void language plpgsql security definer set search_path = 'public' as $$
declare v_actor uuid := encyclopedia_actor(p_actor); v_row record;
begin
  select * into v_row from encyclopedia_memberships where id = p_membership for update;
  if v_row.id is null then raise exception 'A’zolik topilmadi' using errcode = 'P0002'; end if;
  perform encyclopedia_require(v_row.encyclopedia_id, 'members.publish');
  if v_row.encyclopedia_id = primary_encyclopedia_id() then
    raise exception 'Liderlar.uz a’zoligi nomzod holati orqali boshqariladi' using errcode = '22023';
  end if;
  if p_publish and p_status <> 'approved' then raise exception 'Faqat tasdiqlangan a’zo nashr qilinadi' using errcode = '22023'; end if;
  if p_publish and v_row.candidate_id is null then raise exception 'A’zoning biografik profili yo‘q' using errcode = '22023'; end if;
  if p_publish and not v_row.is_published and not exists (select 1 from candidates c where c.id = v_row.candidate_id
      and encyclopedia_candidate_visible(c.status, c.deleted_at, c.origin_encyclopedia_id)) then
    raise exception 'Bu profil Liderlar.uz da nashr qilinmagan, shuning uchun hozir ko‘rsatib bo‘lmaydi' using errcode = '22023';
  end if;
  update encyclopedia_memberships set status = p_status, is_published = p_publish,
    published_at = case when p_publish then coalesce(published_at, now()) else published_at end,
    status_reason = nullif(btrim(p_reason), ''),
    joined_at = case when p_status = 'approved' then coalesce(joined_at, now()) else joined_at end,
    left_at = case when p_status = 'former_member' then coalesce(left_at, now()) else null end
  where id = p_membership;
  perform encyclopedia_log(v_row.encyclopedia_id, v_actor, 'membership.status', 'membership', p_membership::text,
    jsonb_build_object('from', v_row.status, 'to', p_status, 'published', p_publish, 'reason', p_reason));
end;
$$;

/*
 * Tekshiruvchiga OGOHLANTIRISH: shu telefon/telegram bilan profil bormi.
 * Hech narsa birlashtirilmaydi. Tashkilot faqat O'Z a'zolari haqida biladi:
 * aks holda ariza raqamini yozib, begona odamlarni telefon bo'yicha qidirish
 * mumkin bo'lardi. Global natija — faqat platforma administratoriga.
 */
create or replace function public.encyclopedia_application_matches(p_application uuid)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare v_app record; v_digits text; v_tg text; v_ids uuid[]; v_res jsonb;
begin
  select a.encyclopedia_id, a.candidate_id, coalesce(i.phone_e164, a.contact_phone) phone, coalesce(i.telegram_username, a.contact_telegram) tg, i.candidate_id intake_candidate
  into v_app from encyclopedia_applications a left join candidate_intakes i on i.id = a.intake_id and i.encyclopedia_id = a.encyclopedia_id where a.id = p_application;
  perform encyclopedia_require(v_app.encyclopedia_id, 'applications.review');
  v_digits := right(regexp_replace(coalesce(v_app.phone, ''), '\D', '', 'g'), 9);
  v_tg := lower(ltrim(btrim(coalesce(v_app.tg, '')), '@'));
  select coalesce(array_agg(c.id), '{}') into v_ids from candidates c where c.deleted_at is null
    and c.id is distinct from v_app.candidate_id and c.id is distinct from v_app.intake_candidate
    and ((char_length(v_digits) = 9 and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 9) = v_digits)
      or (v_tg <> '' and lower(ltrim(btrim(coalesce(c.telegram_username, '')), '@')) = v_tg));
  v_res := jsonb_build_object('already_member', exists (select 1 from encyclopedia_memberships m where m.encyclopedia_id = v_app.encyclopedia_id and m.candidate_id = any (v_ids)));
  if auth.role() is distinct from 'service_role' and not has_permission('encyclopedias.manage') then return v_res; end if;
  return v_res || (select jsonb_build_object('count', count(*), 'has_account', coalesce(bool_or(c.user_id is not null), false),
    'public', coalesce(jsonb_agg(jsonb_build_object('name', c.full_name, 'slug', c.slug)) filter (where c.status = 'published'), '[]'::jsonb))
    from (select * from candidates x where x.id = any (v_ids) order by x.created_at limit 5) c);
end;
$$;

-- ---------- Panel ro'yxatlari ----------

/*
 * `candidates` jadvali tashkilot adminiga YOPIQ. A'zolar ro'yxati shu RPC
 * orqali, faqat o'z tenantidagi a'zolik va faqat ommaviy ustunlar bilan.
 */
create or replace function public.encyclopedia_members_page(
  p_encyclopedia uuid, p_query text default null, p_status text default null, p_sort text default 'recent', p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, candidate_id uuid, slug text, full_name text, avatar_url text, headline text, status text, is_published boolean, position_title text,
  faculty text, course text, study_group text, points integer, joined_at timestamptz, has_account boolean, owned_profile boolean, total bigint)
language plpgsql stable security definer set search_path = 'public' as $$
declare v_like text := '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform encyclopedia_require(p_encyclopedia, 'members.view');
  return query
  select m.id, m.candidate_id, c.slug, coalesce(c.full_name, p.full_name), coalesce(c.avatar_url, p.avatar_url), coalesce(c.description_items[1], left(c.short_bio, 160)),
    m.status, m.is_published, m.position_title, m.faculty, m.course, m.study_group, m.points, m.joined_at,
    coalesce(m.profile_id, c.user_id) is not null, coalesce(c.origin_encyclopedia_id = m.encyclopedia_id, false), count(*) over ()
  from encyclopedia_memberships m left join candidates c on c.id = m.candidate_id left join profiles p on p.id = m.profile_id
  where m.encyclopedia_id = p_encyclopedia and (p_status is null or m.status = p_status)
    and (v_like = '%%' or coalesce(c.full_name, p.full_name) ilike v_like or m.faculty ilike v_like or m.position_title ilike v_like)
  order by case when p_sort = 'points' then m.points end desc nulls last, case when p_sort = 'name' then coalesce(c.full_name, p.full_name) end,
    m.joined_at desc nulls last, m.id
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.encyclopedia_admins_list(p_encyclopedia uuid)
returns table (id uuid, user_id uuid, full_name text, email text, role_slug text, role_name text, role_rank integer, status text, telegram_linked boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = 'public' as $$
begin
  perform encyclopedia_require(p_encyclopedia, 'admins.view');
  return query select a.id, a.user_id, p.full_name, u.email::text, a.role_slug, r.name, r.rank, a.status, a.telegram_id is not null, a.created_at
  from encyclopedia_admins a join encyclopedia_roles r on r.slug = a.role_slug left join profiles p on p.id = a.user_id left join auth.users u on u.id = a.user_id
  where a.encyclopedia_id = p_encyclopedia order by r.rank desc, a.created_at;
end;
$$;

create or replace function public.encyclopedia_stats(p_encyclopedia uuid)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  perform encyclopedia_require(p_encyclopedia, 'dashboard.view');
  return jsonb_build_object(
    'members', (select jsonb_build_object('total', count(*), 'approved', count(*) filter (where status = 'approved'), 'published', count(*) filter (where is_published),
      'suspended', count(*) filter (where status = 'suspended'), 'former', count(*) filter (where status = 'former_member'),
      'with_account', count(*) filter (where profile_id is not null)) from encyclopedia_memberships where encyclopedia_id = p_encyclopedia),
    'applications', (select jsonb_build_object('open', count(*) filter (where status in ('submitted', 'needs_info')), 'link_sent', count(*) filter (where status = 'link_sent'),
      'approved', count(*) filter (where status = 'approved'), 'rejected', count(*) filter (where status = 'rejected'),
      'last_30_days', count(*) filter (where submitted_at > now() - interval '30 days')) from encyclopedia_applications where encyclopedia_id = p_encyclopedia),
    'articles', (select count(*) from encyclopedia_articles where encyclopedia_id = p_encyclopedia and status = 'published'),
    'events', (select count(*) from encyclopedia_events where encyclopedia_id = p_encyclopedia and status = 'published' and starts_at > now()),
    'certificates', (select count(*) from encyclopedia_certificates where encyclopedia_id = p_encyclopedia and status = 'active'),
    'admins', (select count(*) from encyclopedia_admins where encyclopedia_id = p_encyclopedia and status = 'active'),
    'faculties', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select faculty as label, count(*) as value from encyclopedia_memberships
      where encyclopedia_id = p_encyclopedia and status = 'approved' and faculty is not null group by faculty order by count(*) desc, faculty limit 10) x),
    'growth', (select jsonb_agg(jsonb_build_object('label', to_char(d, 'YYYY-MM'), 'value',
        (select count(*) from encyclopedia_memberships m where m.encyclopedia_id = p_encyclopedia and m.status = 'approved' and m.joined_at >= d and m.joined_at < d + interval '1 month')) order by d)
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') d));
end;
$$;

/*
 * GLOBAL DASHBOARD. Noyob odam va a'zolik ATAYLAB alohida: bitta inson
 * uchta tashkilotda bo'lsa — 1 noyob a'zo, 3 a'zolik.
 */
create or replace function public.encyclopedia_platform_stats()
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if auth.role() is distinct from 'service_role' and not has_permission('encyclopedias.view') and not has_permission('encyclopedias.manage') then
    raise exception 'Ruxsat yo‘q' using errcode = '42501';
  end if;
  return (with approved as (
      select m.encyclopedia_id, m.is_published, m.joined_at, coalesce(m.profile_id, c.user_id, m.candidate_id) as person
      from encyclopedia_memberships m left join candidates c on c.id = m.candidate_id where m.status = 'approved'),
    orgs as (select * from encyclopedias where not is_primary)
    select jsonb_build_object(
      'encyclopedias', (select count(*) from encyclopedias),
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from encyclopedias group by 1) s),
      'unique_members', (select count(distinct person) from approved),
      'memberships', (select count(*) from approved),
      'org_memberships', (select count(*) from approved where encyclopedia_id <> primary_encyclopedia_id()),
      'published_profiles', (select count(*) from approved where is_published),
      'open_applications', (select count(*) from encyclopedia_applications where status in ('submitted', 'needs_info')),
      'applications_7d', (select count(*) from encyclopedia_applications where submitted_at > now() - interval '7 days'),
      'active_admins', (select count(distinct user_id) from encyclopedia_admins where status = 'active'),
      'pending_requests', (select count(*) from encyclopedia_onboarding_links where status = 'submitted'),
      'by_type', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select t.name as label, count(*) as value from orgs o join encyclopedia_types t on t.slug = o.type_slug group by t.name order by 2 desc, 1) x),
      'by_country', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select country_code as label, count(*) as value from orgs group by 1 order by 2 desc, 1) x),
      'top_organizations', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select e.id, e.short_name as label, e.slug, count(a.person) as value from encyclopedias e
        left join approved a on a.encyclopedia_id = e.id where e.status = 'active' group by e.id order by 4 desc, 2 limit 10) x),
      'growth', (select jsonb_agg(jsonb_build_object('label', to_char(d, 'YYYY-MM'),
          'memberships', (select count(*) from approved a where a.joined_at >= d and a.joined_at < d + interval '1 month'),
          'encyclopedias', (select count(*) from encyclopedias e where e.created_at >= d and e.created_at < d + interval '1 month')) order by d)
        from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') d)));
end;
$$;

/*
 * PANEL ESHIGI. Joriy foydalanuvchining shu tashkilotdagi AMALDAGI ruxsatlari.
 * Ro'yxat RLS bilan bitta funksiyadan (`encyclopedia_ids_with`) hisoblanadi —
 * panel ko'rsatgan tugma bilan baza ruxsat bergan amal ajralib ketmaydi.
 */
create or replace function public.encyclopedia_my_access(p_slug text)
returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object('id', e.id, 'slug', e.slug, 'name', e.name, 'short_name', e.short_name, 'status', e.status,
    'status_reason', e.status_reason, 'type_name', t.name,
    'logo_url', coalesce(b.published #>> '{identity,logoUrl}', b.draft #>> '{identity,logoUrl}'),
    'host', (select d.hostname from encyclopedia_domains d where d.encyclopedia_id = e.id and d.is_primary),
    'admin_id', a.id, 'role', a.role_slug, 'role_name', r.name, 'role_rank', case when has_permission('encyclopedias.manage') then 1000 else coalesce(r.rank, 0) end,
    'platform', has_permission('encyclopedias.view') or has_permission('encyclopedias.manage'),
    'permissions', (select coalesce(jsonb_agg(p.key order by p.sort_order), '[]'::jsonb) from encyclopedia_permissions p
      where e.id in (select encyclopedia_ids_with(p.key))),
    'modules', (select coalesce(jsonb_object_agg(m.module_key, m.state), '{}'::jsonb) from encyclopedia_modules m where m.encyclopedia_id = e.id))
  from encyclopedias e
  join encyclopedia_types t on t.slug = e.type_slug
  left join encyclopedia_branding b on b.encyclopedia_id = e.id
  left join encyclopedia_admins a on a.encyclopedia_id = e.id and a.user_id = auth.uid() and a.status = 'active'
  left join encyclopedia_roles r on r.slug = a.role_slug
  where e.slug = lower(p_slug) and not e.is_primary and auth.uid() is not null
    and e.id in (select encyclopedia_ids_with('dashboard.view'))
$$;

/* Foydalanuvchi kabineti: o'z a'zoliklari va arizalari. */
create or replace function public.encyclopedia_my_overview()
returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object(
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'status', m.status, 'is_published', m.is_published, 'joined_at', m.joined_at,
        'position_title', m.position_title, 'faculty', m.faculty, 'course', m.course, 'study_group', m.study_group, 'org_bio', m.org_bio,
        'achievements', m.achievements, 'points', m.points,
        'rank', case when m.is_published and not e.is_primary and encyclopedia_module_on(e.id, 'rankings') then
          (select count(*) + 1 from encyclopedia_memberships x join candidates xc on xc.id = x.candidate_id and encyclopedia_candidate_visible(xc.status, xc.deleted_at, xc.origin_encyclopedia_id)
            where x.encyclopedia_id = m.encyclopedia_id and x.is_published and x.points > m.points) end,
        'member_slug', c.slug, 'encyclopedia', jsonb_build_object('id', e.id, 'slug', e.slug, 'name', e.name, 'short_name', e.short_name, 'is_primary', e.is_primary,
          'status', e.status, 'logo_url', b.published #>> '{identity,logoUrl}', 'host', d.hostname)) order by e.is_primary desc, m.joined_at desc nulls last)
      from encyclopedia_memberships m join encyclopedias e on e.id = m.encyclopedia_id and e.status <> 'archived'
      left join candidates c on c.id = m.candidate_id left join encyclopedia_branding b on b.encyclopedia_id = e.id
      left join encyclopedia_domains d on d.encyclopedia_id = e.id and d.is_primary
      where m.profile_id = auth.uid() or c.user_id = auth.uid()), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status, 'submitted_at', a.submitted_at, 'review_note', a.review_note,
        'encyclopedia', jsonb_build_object('slug', e.slug, 'name', e.name)) order by a.created_at desc)
      from encyclopedia_applications a join encyclopedias e on e.id = a.encyclopedia_id where a.profile_id = auth.uid() and a.status in ('submitted', 'needs_info', 'rejected')), '[]'::jsonb))
$$;

-- ---------- Ommaviy sayt ----------

/* Ochiq eshik: tenant faol VA modul yoqilgan. service_role — faqat imzolangan preview uchun. */
create or replace function public.encyclopedia_open(p_encyclopedia uuid, p_module text)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select exists (select 1 from encyclopedias e where e.id = p_encyclopedia and not e.is_primary and (e.status = 'active' or auth.role() = 'service_role'))
    and encyclopedia_module_on(p_encyclopedia, p_module)
$$;

create or replace function public.encyclopedia_public_config(p_slug text default null, p_host text default null, p_preview boolean default false)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare v_enc record; v_host record; v_redirect boolean := false; v_preview boolean := p_preview and coalesce(auth.role() = 'service_role', false);
begin
  if p_host is not null then
    select * into v_host from encyclopedia_domains where hostname = lower(p_host) and status = 'active';
    if v_host.id is null then return null; end if;
    v_redirect := v_host.redirect_to_primary and not v_host.is_primary;
    select * into v_enc from encyclopedias where id = v_host.encyclopedia_id;
  else
    select * into v_enc from encyclopedias where slug = lower(p_slug);
  end if;
  if v_enc.id is null or v_enc.is_primary or not (v_enc.status = 'active' or v_preview) then return null; end if;
  return (select jsonb_build_object('id', v_enc.id, 'slug', v_enc.slug, 'name', v_enc.name, 'shortName', v_enc.short_name, 'typeName', t.name,
      'countryCode', v_enc.country_code, 'region', v_enc.region, 'description', v_enc.description, 'websiteUrl', v_enc.website_url,
      'email', v_enc.public_email, 'phone', v_enc.public_phone, 'address', v_enc.address, 'socials', v_enc.socials,
      'branding', case when v_preview then b.draft else coalesce(b.published, '{}'::jsonb) end, 'brandingVersion', b.published_version,
      'modules', (select jsonb_object_agg(m.module_key, m.state) from encyclopedia_modules m where m.encyclopedia_id = v_enc.id),
      'primaryHost', (select d.hostname from encyclopedia_domains d where d.encyclopedia_id = v_enc.id and d.is_primary),
      'redirectToPrimary', v_redirect, 'preview', v_preview)
    from encyclopedia_types t left join encyclopedia_branding b on b.encyclopedia_id = v_enc.id where t.slug = v_enc.type_slug);
end;
$$;

create or replace function public.encyclopedia_public_members(
  p_encyclopedia uuid, p_query text default null, p_sort text default 'recent', p_limit integer default 24, p_offset integer default 0)
returns table (slug text, full_name text, avatar_url text, headline text, position_title text, faculty text, course text, points integer, place bigint, total bigint)
language plpgsql stable security definer set search_path = 'public' as $$
declare v_like text := '%' || replace(replace(replace(left(btrim(coalesce(p_query, '')), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_ranked boolean := encyclopedia_open(p_encyclopedia, 'rankings');
begin
  if not encyclopedia_open(p_encyclopedia, 'candidates') or (p_sort = 'points' and not v_ranked) then return; end if;
  return query
  select c.slug, c.full_name, c.avatar_url, coalesce(c.description_items[1], left(c.short_bio, 160)), m.position_title, m.faculty, m.course,
    case when v_ranked then m.points end, case when v_ranked then rank() over (order by m.points desc) end, count(*) over ()
  from encyclopedia_memberships m join candidates c on c.id = m.candidate_id and encyclopedia_candidate_visible(c.status, c.deleted_at, c.origin_encyclopedia_id)
  where m.encyclopedia_id = p_encyclopedia and m.is_published
    and (v_like = '%%' or c.full_name ilike v_like or m.faculty ilike v_like or m.position_title ilike v_like)
  order by case when p_sort = 'points' then m.points end desc nulls last, case when p_sort = 'name' then c.full_name end, m.published_at desc nulls last, m.id
  limit least(greatest(p_limit, 1), 60) offset least(greatest(p_offset, 0), 100000);
end;
$$;

create or replace function public.encyclopedia_public_member(p_encyclopedia uuid, p_slug text)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare v_m record; v_c record; v_minor boolean;
begin
  if not encyclopedia_open(p_encyclopedia, 'biographies') then return null; end if;
  select * into v_c from candidates c where c.slug = p_slug and encyclopedia_candidate_visible(c.status, c.deleted_at, c.origin_encyclopedia_id);
  if v_c.id is null then return null; end if;
  select * into v_m from encyclopedia_memberships where encyclopedia_id = p_encyclopedia and candidate_id = v_c.id and is_published;
  if v_m.id is null then return null; end if;
  v_minor := encyclopedia_is_minor(v_c.birth_date, v_c.birth_year) or exists (select 1 from encyclopedia_applications a where a.membership_id = v_m.id and a.is_minor);
  return jsonb_build_object('slug', v_c.slug, 'fullName', v_c.full_name, 'avatarUrl', v_c.avatar_url, 'shortBio', v_c.short_bio, 'highlights', v_c.description_items,
    'birthYear', case when not v_minor then substring(v_c.birth_year from '\d{4}') end, 'birthPlace', case when not v_minor then v_c.birth_place end,
    'currentLocation', case when not v_minor then v_c.current_location end, 'education', v_c.education_summary, 'field', v_c.activity_field, 'languages', v_c.languages,
    'onLiderlar', v_c.status = 'published', 'updatedAt', v_c.updated_at,
    'membership', jsonb_build_object('position', v_m.position_title, 'faculty', v_m.faculty, 'course', v_m.course, 'group', v_m.study_group, 'bio', v_m.org_bio,
      'achievements', v_m.achievements, 'joinedAt', v_m.joined_at, 'points', case when encyclopedia_open(p_encyclopedia, 'rankings') then v_m.points end),
    'sections', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'content', s.content) order by s.sort_order)
      from candidate_sections s where s.candidate_id = v_c.id and s.review_state = 'published'), '[]'::jsonb),
    'links', case when v_minor then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('title', l.title, 'url', l.url) order by l.sort_order)
      from social_links l where l.candidate_id = v_c.id and l.review_state = 'published' and l.url ~ '^https?://'), '[]'::jsonb) end,
    'certificates', case when encyclopedia_open(p_encyclopedia, 'certificates') then coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'title', x.title, 'issuedOn', x.issued_on) order by x.issued_on desc)
      from encyclopedia_certificates x where x.membership_id = v_m.id and x.status = 'active'), '[]'::jsonb) else '[]'::jsonb end);
end;
$$;

create or replace function public.encyclopedia_public_articles(p_encyclopedia uuid, p_limit integer default 12, p_offset integer default 0)
returns table (slug text, title text, excerpt text, cover_url text, author_name text, published_at timestamptz, total bigint)
language sql stable security definer set search_path = 'public' as $$
  select a.slug, a.title, a.excerpt, a.cover_url, a.author_name, a.published_at, count(*) over () from encyclopedia_articles a
  where a.encyclopedia_id = p_encyclopedia and a.status = 'published' and encyclopedia_open(p_encyclopedia, 'articles')
  order by a.published_at desc, a.id limit least(greatest(p_limit, 1), 60) offset least(greatest(p_offset, 0), 100000)
$$;

create or replace function public.encyclopedia_public_article(p_encyclopedia uuid, p_slug text)
returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object('slug', a.slug, 'title', a.title, 'excerpt', a.excerpt, 'content', a.content, 'coverUrl', a.cover_url, 'authorName', a.author_name, 'publishedAt', a.published_at)
  from encyclopedia_articles a where a.encyclopedia_id = p_encyclopedia and a.slug = p_slug and a.status = 'published' and encyclopedia_open(p_encyclopedia, 'articles')
$$;

create or replace function public.encyclopedia_public_events(p_encyclopedia uuid, p_past boolean default false, p_limit integer default 12, p_offset integer default 0)
returns table (id uuid, title text, description text, location text, starts_at timestamptz, ends_at timestamptz, cover_url text, registration_url text, status text, total bigint)
language sql stable security definer set search_path = 'public' as $$
  select v.id, v.title, v.description, v.location, v.starts_at, v.ends_at, v.cover_url, v.registration_url, v.status, count(*) over () from encyclopedia_events v
  where v.encyclopedia_id = p_encyclopedia and v.status in ('published', 'cancelled') and encyclopedia_open(p_encyclopedia, 'events')
    and (coalesce(v.ends_at, v.starts_at) < now()) = p_past
  order by case when p_past then v.starts_at end desc, v.starts_at, v.id limit least(greatest(p_limit, 1), 60) offset least(greatest(p_offset, 0), 100000)
$$;

create or replace function public.encyclopedia_public_certificate(p_encyclopedia uuid, p_code text)
returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object('code', x.code, 'title', x.title, 'description', x.description, 'issuedOn', x.issued_on, 'status', x.status,
    'holder', coalesce(c.full_name, p.full_name), 'holderSlug', case when m.is_published and encyclopedia_candidate_visible(c.status, c.deleted_at, c.origin_encyclopedia_id) then c.slug end)
  from encyclopedia_certificates x join encyclopedia_memberships m on m.id = x.membership_id
  left join candidates c on c.id = m.candidate_id left join profiles p on p.id = m.profile_id
  where x.encyclopedia_id = p_encyclopedia and x.code = upper(btrim(p_code)) and encyclopedia_open(p_encyclopedia, 'certificates')
$$;

create or replace function public.encyclopedia_public_stats(p_encyclopedia uuid)
returns jsonb language sql stable security definer set search_path = 'public' as $$
  with shown as (select m.faculty from encyclopedia_memberships m join candidates c on c.id = m.candidate_id and encyclopedia_candidate_visible(c.status, c.deleted_at, c.origin_encyclopedia_id)
    where m.encyclopedia_id = p_encyclopedia and m.is_published)
  select case when encyclopedia_open(p_encyclopedia, 'statistics') then jsonb_build_object(
    'members', (select count(*) from shown),
    'faculties', (select count(distinct faculty) from shown),
    'articles', case when encyclopedia_open(p_encyclopedia, 'articles') then (select count(*) from encyclopedia_articles where encyclopedia_id = p_encyclopedia and status = 'published') end,
    'events', case when encyclopedia_open(p_encyclopedia, 'events') then (select count(*) from encyclopedia_events where encyclopedia_id = p_encyclopedia and status = 'published') end) end
$$;

create or replace function public.encyclopedia_public_sitemap(p_encyclopedia uuid)
returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object(
    'members', case when encyclopedia_open(p_encyclopedia, 'biographies') then coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'at', x.updated_at)) from (
      select c.slug, c.updated_at from encyclopedia_memberships m join candidates c on c.id = m.candidate_id and encyclopedia_candidate_visible(c.status, c.deleted_at, c.origin_encyclopedia_id)
      where m.encyclopedia_id = p_encyclopedia and m.is_published order by m.published_at desc limit 10000) x), '[]'::jsonb) else '[]'::jsonb end,
    'articles', case when encyclopedia_open(p_encyclopedia, 'articles') then coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'at', x.updated_at)) from (
      select a.slug, a.updated_at from encyclopedia_articles a where a.encyclopedia_id = p_encyclopedia and a.status = 'published' order by a.published_at desc limit 5000) x), '[]'::jsonb) else '[]'::jsonb end)
$$;

/* Ariza sahifasi uchun faol ensiklopediyalar katalogi. */
create or replace function public.encyclopedia_directory(p_query text default null, p_limit integer default 24, p_offset integer default 0)
returns table (slug text, name text, short_name text, type_name text, region text, logo_url text, host text, accepts_applications boolean, total bigint)
language sql stable security definer set search_path = 'public' as $$
  select e.slug, e.name, e.short_name, t.name, e.region, b.published #>> '{identity,logoUrl}', d.hostname, encyclopedia_module_on(e.id, 'applications'), count(*) over ()
  from encyclopedias e join encyclopedia_types t on t.slug = e.type_slug left join encyclopedia_branding b on b.encyclopedia_id = e.id
  left join encyclopedia_domains d on d.encyclopedia_id = e.id and d.is_primary
  where e.status = 'active' and not e.is_primary
    and (nullif(btrim(coalesce(p_query, '')), '') is null
      or e.name ilike '%' || replace(replace(replace(left(btrim(p_query), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%')
  order by e.name, e.id limit least(greatest(p_limit, 1), 60) offset least(greatest(p_offset, 0), 100000)
$$;

-- ---------- Funksiya huquqlari ----------
-- Supabase yangi funksiyaga hammaga EXECUTE beradi: avval hammasi nomma-nom yopiladi,
-- keyin faqat keraklilari ochiladi (tests/rls-hardening.test.ts shu ro'yxatni o'qiydi).

revoke all on function public.candidate_intakes_sync_application() from public, anon, authenticated;
revoke all on function public.candidate_intakes_tenant_is_fixed() from public, anon, authenticated;
revoke all on function public.candidates_block_foreign_publish() from public, anon, authenticated;
revoke all on function public.candidates_set_origin_encyclopedia() from public, anon, authenticated;
revoke all on function public.candidates_sync_memberships() from public, anon, authenticated;
revoke all on function public.encyclopedia_accept_invite(text) from public, anon, authenticated;
revoke all on function public.encyclopedia_actor(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_actor_rank(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_admins_list(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_append_only() from public, anon, authenticated;
revoke all on function public.encyclopedia_application_matches(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_apply(uuid,jsonb) from public, anon, authenticated;
revoke all on function public.encyclopedia_backfill_primary(boolean) from public, anon, authenticated;
revoke all on function public.encyclopedia_candidate_visible(text,timestamp with time zone,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_is_minor(date,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_profile_removed() from public, anon, authenticated;
revoke all on function public.encyclopedia_can(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_content_stamp() from public, anon, authenticated;
revoke all on function public.encyclopedia_create(jsonb,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_directory(text,integer,integer) from public, anon, authenticated;
revoke all on function public.encyclopedia_domains_guard() from public, anon, authenticated;
revoke all on function public.encyclopedia_ids_with(text) from public, anon, authenticated;
revoke all on function public.encyclopedia_invite_admin(uuid,text,text,text,timestamp with time zone,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_link_telegram(text,bigint,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_log(uuid,uuid,text,text,text,jsonb) from public, anon, authenticated;
revoke all on function public.encyclopedia_members_page(uuid,text,text,text,integer,integer) from public, anon, authenticated;
revoke all on function public.encyclopedia_module_on(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_modules_guard() from public, anon, authenticated;
revoke all on function public.encyclopedia_my_access(text) from public, anon, authenticated;
revoke all on function public.encyclopedia_my_overview() from public, anon, authenticated;
revoke all on function public.encyclopedia_open(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_platform_stats() from public, anon, authenticated;
revoke all on function public.encyclopedia_points_apply() from public, anon, authenticated;
revoke all on function public.encyclopedia_public_article(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_articles(uuid,integer,integer) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_certificate(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_config(text,text,boolean) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_events(uuid,boolean,integer,integer) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_member(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_members(uuid,text,text,integer,integer) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_sitemap(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_public_stats(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_publish_branding(uuid,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_require(uuid,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_restore_branding(uuid,integer,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_review_application(uuid,text,text,boolean,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_revoke_invite(uuid,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_same_tenant() from public, anon, authenticated;
revoke all on function public.encyclopedia_set_membership(uuid,text,boolean,text,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_set_module(uuid,text,text,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_set_status(uuid,text,text,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_stats(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_submit_site_form(uuid,jsonb) from public, anon, authenticated;
revoke all on function public.encyclopedia_telegram_scopes(bigint,text) from public, anon, authenticated;
revoke all on function public.encyclopedia_update_admin(uuid,text,text,uuid) from public, anon, authenticated;
revoke all on function public.encyclopedia_withdraw_application(uuid) from public, anon, authenticated;
revoke all on function public.encyclopedias_guard() from public, anon, authenticated;
revoke all on function public.primary_encyclopedia_id() from public, anon, authenticated;

grant execute on function public.candidate_intakes_sync_application() to service_role;
grant execute on function public.candidate_intakes_tenant_is_fixed() to service_role;
grant execute on function public.candidates_block_foreign_publish() to service_role;
grant execute on function public.candidates_set_origin_encyclopedia() to service_role;
grant execute on function public.candidates_sync_memberships() to service_role;
grant execute on function public.encyclopedia_accept_invite(text) to service_role;
grant execute on function public.encyclopedia_actor(uuid) to service_role;
grant execute on function public.encyclopedia_actor_rank(uuid) to service_role;
grant execute on function public.encyclopedia_admins_list(uuid) to service_role;
grant execute on function public.encyclopedia_append_only() to service_role;
grant execute on function public.encyclopedia_application_matches(uuid) to service_role;
grant execute on function public.encyclopedia_apply(uuid,jsonb) to service_role;
grant execute on function public.encyclopedia_backfill_primary(boolean) to service_role;
grant execute on function public.encyclopedia_candidate_visible(text,timestamp with time zone,uuid) to service_role;
grant execute on function public.encyclopedia_is_minor(date,text) to service_role;
grant execute on function public.encyclopedia_profile_removed() to service_role;
grant execute on function public.encyclopedia_can(uuid,text) to service_role;
grant execute on function public.encyclopedia_content_stamp() to service_role;
grant execute on function public.encyclopedia_create(jsonb,uuid) to service_role;
grant execute on function public.encyclopedia_directory(text,integer,integer) to service_role;
grant execute on function public.encyclopedia_domains_guard() to service_role;
grant execute on function public.encyclopedia_ids_with(text) to service_role;
grant execute on function public.encyclopedia_invite_admin(uuid,text,text,text,timestamp with time zone,uuid) to service_role;
grant execute on function public.encyclopedia_link_telegram(text,bigint,text) to service_role;
grant execute on function public.encyclopedia_log(uuid,uuid,text,text,text,jsonb) to service_role;
grant execute on function public.encyclopedia_members_page(uuid,text,text,text,integer,integer) to service_role;
grant execute on function public.encyclopedia_module_on(uuid,text) to service_role;
grant execute on function public.encyclopedia_modules_guard() to service_role;
grant execute on function public.encyclopedia_my_access(text) to service_role;
grant execute on function public.encyclopedia_my_overview() to service_role;
grant execute on function public.encyclopedia_open(uuid,text) to service_role;
grant execute on function public.encyclopedia_platform_stats() to service_role;
grant execute on function public.encyclopedia_points_apply() to service_role;
grant execute on function public.encyclopedia_public_article(uuid,text) to service_role;
grant execute on function public.encyclopedia_public_articles(uuid,integer,integer) to service_role;
grant execute on function public.encyclopedia_public_certificate(uuid,text) to service_role;
grant execute on function public.encyclopedia_public_config(text,text,boolean) to service_role;
grant execute on function public.encyclopedia_public_events(uuid,boolean,integer,integer) to service_role;
grant execute on function public.encyclopedia_public_member(uuid,text) to service_role;
grant execute on function public.encyclopedia_public_members(uuid,text,text,integer,integer) to service_role;
grant execute on function public.encyclopedia_public_sitemap(uuid) to service_role;
grant execute on function public.encyclopedia_public_stats(uuid) to service_role;
grant execute on function public.encyclopedia_publish_branding(uuid,uuid) to service_role;
grant execute on function public.encyclopedia_require(uuid,text) to service_role;
grant execute on function public.encyclopedia_restore_branding(uuid,integer,uuid) to service_role;
grant execute on function public.encyclopedia_review_application(uuid,text,text,boolean,uuid) to service_role;
grant execute on function public.encyclopedia_revoke_invite(uuid,uuid) to service_role;
grant execute on function public.encyclopedia_same_tenant() to service_role;
grant execute on function public.encyclopedia_set_membership(uuid,text,boolean,text,uuid) to service_role;
grant execute on function public.encyclopedia_set_module(uuid,text,text,uuid) to service_role;
grant execute on function public.encyclopedia_set_status(uuid,text,text,uuid) to service_role;
grant execute on function public.encyclopedia_stats(uuid) to service_role;
grant execute on function public.encyclopedia_submit_site_form(uuid,jsonb) to service_role;
grant execute on function public.encyclopedia_telegram_scopes(bigint,text) to service_role;
grant execute on function public.encyclopedia_update_admin(uuid,text,text,uuid) to service_role;
grant execute on function public.encyclopedia_withdraw_application(uuid) to service_role;
grant execute on function public.encyclopedias_guard() to service_role;
grant execute on function public.primary_encyclopedia_id() to service_role;

-- Ommaviy sayt: faqat faol tenantning nashr qilingan ma'lumoti.
grant execute on function public.encyclopedia_directory(text,integer,integer) to anon, authenticated;
grant execute on function public.encyclopedia_public_article(uuid,text) to anon, authenticated;
grant execute on function public.encyclopedia_public_articles(uuid,integer,integer) to anon, authenticated;
grant execute on function public.encyclopedia_public_certificate(uuid,text) to anon, authenticated;
grant execute on function public.encyclopedia_public_config(text,text,boolean) to anon, authenticated;
grant execute on function public.encyclopedia_public_events(uuid,boolean,integer,integer) to anon, authenticated;
grant execute on function public.encyclopedia_public_member(uuid,text) to anon, authenticated;
grant execute on function public.encyclopedia_public_members(uuid,text,text,integer,integer) to anon, authenticated;
grant execute on function public.encyclopedia_public_sitemap(uuid) to anon, authenticated;
grant execute on function public.encyclopedia_public_stats(uuid) to anon, authenticated;

-- Kirgan foydalanuvchi: har biri ichida auth.uid() va tenant ruxsatini o'zi tekshiradi.
grant execute on function public.encyclopedia_accept_invite(text) to authenticated;
grant execute on function public.encyclopedia_admins_list(uuid) to authenticated;
grant execute on function public.encyclopedia_application_matches(uuid) to authenticated;
grant execute on function public.encyclopedia_apply(uuid,jsonb) to authenticated;
grant execute on function public.encyclopedia_can(uuid,text) to authenticated;
grant execute on function public.encyclopedia_ids_with(text) to authenticated;
grant execute on function public.encyclopedia_invite_admin(uuid,text,text,text,timestamp with time zone,uuid) to authenticated;
grant execute on function public.encyclopedia_members_page(uuid,text,text,text,integer,integer) to authenticated;
grant execute on function public.encyclopedia_module_on(uuid,text) to authenticated;
grant execute on function public.encyclopedia_my_access(text) to authenticated;
grant execute on function public.encyclopedia_my_overview() to authenticated;
grant execute on function public.encyclopedia_platform_stats() to authenticated;
grant execute on function public.encyclopedia_publish_branding(uuid,uuid) to authenticated;
grant execute on function public.encyclopedia_restore_branding(uuid,integer,uuid) to authenticated;
grant execute on function public.encyclopedia_review_application(uuid,text,text,boolean,uuid) to authenticated;
grant execute on function public.encyclopedia_revoke_invite(uuid,uuid) to authenticated;
grant execute on function public.encyclopedia_set_membership(uuid,text,boolean,text,uuid) to authenticated;
grant execute on function public.encyclopedia_set_module(uuid,text,text,uuid) to authenticated;
grant execute on function public.encyclopedia_stats(uuid) to authenticated;
grant execute on function public.encyclopedia_update_admin(uuid,text,text,uuid) to authenticated;
grant execute on function public.encyclopedia_withdraw_application(uuid) to authenticated;
grant execute on function public.primary_encyclopedia_id() to authenticated;

-- ---------- Storage ----------
-- Yozish siyosati YO'Q: fayl faqat server tekshiruvidan (ruxsat, tur, qayta kodlash) keyin yoziladi.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('encyclopedia-assets', 'encyclopedia-assets', true, 8388608, array['image/png', 'image/jpeg', 'image/webp']),
  ('encyclopedia-private', 'encyclopedia-private', false, 15728640, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
