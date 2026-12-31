-- ============================================================
-- Liderlar 3.0 — a'zolik, arizalar va tashkilot kontenti
--
-- BITTA INSON = BITTA GLOBAL AKKAUNT. Shaxs `candidates` (biografiya)
-- va `profiles` (akkaunt) da bitta bo'lib qoladi; bu yerda faqat uning
-- tashkilotdagi A'ZOLIGI saqlanadi.
-- ============================================================

set local lock_timeout = '8s';

create table if not exists public.encyclopedia_memberships (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete restrict,
  candidate_id uuid references public.candidates (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended', 'former_member')),
  status_reason text check (status_reason is null or char_length(status_reason) <= 1000),
  is_published boolean not null default false,
  published_at timestamptz,
  -- Tashkilotga tegishli ma'lumotlar — global profilga yozilmaydi.
  position_title text check (position_title is null or char_length(position_title) <= 160),
  faculty text check (faculty is null or char_length(faculty) <= 160),
  course text check (course is null or char_length(course) <= 60),
  study_group text check (study_group is null or char_length(study_group) <= 60),
  org_bio text check (org_bio is null or char_length(org_bio) <= 3000),
  achievements text[] not null default '{}' check (cardinality(achievements) <= 50),
  points integer not null default 0,
  source text not null default 'admin' check (source in ('backfill', 'sync', 'intake', 'cabinet', 'admin')),
  joined_at timestamptz,
  left_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint encyclopedia_memberships_person check (candidate_id is not null or profile_id is not null),
  constraint encyclopedia_memberships_publish check (not is_published or (status = 'approved' and candidate_id is not null))
);
create unique index if not exists encyclopedia_memberships_candidate on public.encyclopedia_memberships (encyclopedia_id, candidate_id) where candidate_id is not null;
create unique index if not exists encyclopedia_memberships_profile on public.encyclopedia_memberships (encyclopedia_id, profile_id) where profile_id is not null;
create index if not exists encyclopedia_memberships_by_candidate on public.encyclopedia_memberships (candidate_id);
create index if not exists encyclopedia_memberships_by_profile on public.encyclopedia_memberships (profile_id) where profile_id is not null;
create index if not exists encyclopedia_memberships_list on public.encyclopedia_memberships (encyclopedia_id, status, joined_at desc);
create index if not exists encyclopedia_memberships_points on public.encyclopedia_memberships (encyclopedia_id, points desc) where is_published;
create or replace trigger trg_encyclopedia_memberships_updated before update on public.encyclopedia_memberships
  for each row execute function public.set_updated_at();

/*
 * Akkaunt butunlay o'chirilsa, biografiyasi yo'q a'zolik ham ketadi: `profile_id`
 * bo'shab qolsa qatorda shaxs qolmasdi va cheklov akkauntni o'chirishni to'xtatardi.
 */
create or replace function public.encyclopedia_profile_removed()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  delete from encyclopedia_memberships where profile_id = old.id and candidate_id is null;
  return old;
end;
$$;
create or replace trigger trg_profiles_encyclopedia_removed before delete on public.profiles
  for each row execute function public.encyclopedia_profile_removed();

create table if not exists public.encyclopedia_applications (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete restrict,
  source text not null check (source in ('panel_link', 'telegram_link', 'site_form', 'cabinet')),
  -- link_sent: havola yaratilgan, nomzod hali yubormagan
  status text not null default 'submitted'
    check (status in ('link_sent', 'submitted', 'needs_info', 'approved', 'rejected', 'withdrawn')),
  intake_id uuid unique references public.candidate_intakes (id) on delete set null,
  candidate_id uuid references public.candidates (id) on delete set null,
  profile_id uuid references public.profiles (id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 3 and 160),
  position_title text check (position_title is null or char_length(position_title) <= 160),
  faculty text check (faculty is null or char_length(faculty) <= 160),
  course text check (course is null or char_length(course) <= 60),
  study_group text check (study_group is null or char_length(study_group) <= 60),
  message text check (message is null or char_length(message) <= 2000),
  -- Aloqa faqat arizachining O'ZI shu tashkilotga bergan bo'lsa to'ldiriladi.
  contact_phone text check (contact_phone is null or char_length(contact_phone) <= 40),
  contact_telegram text check (contact_telegram is null or char_length(contact_telegram) <= 64),
  consent_at timestamptz,
  is_minor boolean not null default false,
  guardian_name text check (guardian_name is null or char_length(guardian_name) <= 160),
  guardian_phone text check (guardian_phone is null or char_length(guardian_phone) <= 40),
  guardian_consent_at timestamptz,
  membership_id uuid references public.encyclopedia_memberships (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_by_telegram_id bigint,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists encyclopedia_applications_list on public.encyclopedia_applications (encyclopedia_id, status, created_at desc);
create index if not exists encyclopedia_applications_profile on public.encyclopedia_applications (profile_id) where profile_id is not null;
-- Takroriy ariza: bitta odamdan bitta tashkilotga bir vaqtda faqat bitta ochiq ariza.
create unique index if not exists encyclopedia_applications_open_profile on public.encyclopedia_applications (encyclopedia_id, profile_id)
  where profile_id is not null and status in ('submitted', 'needs_info');
create unique index if not exists encyclopedia_applications_open_phone on public.encyclopedia_applications (encyclopedia_id, contact_phone)
  where source = 'site_form' and contact_phone is not null and status in ('submitted', 'needs_info');
create or replace trigger trg_encyclopedia_applications_updated before update on public.encyclopedia_applications
  for each row execute function public.set_updated_at();

create table if not exists public.encyclopedia_articles (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete restrict,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]$'),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  excerpt text check (excerpt is null or char_length(excerpt) <= 400),
  content text not null default '' check (char_length(content) <= 60000),
  cover_url text check (cover_url is null or cover_url ~ '^https?://'),
  author_name text check (author_name is null or char_length(author_name) <= 160),
  membership_id uuid references public.encyclopedia_memberships (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (encyclopedia_id, slug)
);
create index if not exists encyclopedia_articles_list on public.encyclopedia_articles (encyclopedia_id, status, published_at desc);

create table if not exists public.encyclopedia_events (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  location text check (location is null or char_length(location) <= 300),
  starts_at timestamptz not null,
  ends_at timestamptz,
  cover_url text check (cover_url is null or cover_url ~ '^https?://'),
  registration_url text check (registration_url is null or registration_url ~ '^https?://'),
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled', 'archived')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index if not exists encyclopedia_events_list on public.encyclopedia_events (encyclopedia_id, status, starts_at);

create table if not exists public.encyclopedia_certificates (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete restrict,
  membership_id uuid not null references public.encyclopedia_memberships (id) on delete cascade,
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  description text check (description is null or char_length(description) <= 1000),
  issued_on date not null default current_date,
  status text not null default 'active' check (status in ('active', 'revoked')),
  revoked_reason text check (revoked_reason is null or char_length(revoked_reason) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists encyclopedia_certificates_list on public.encyclopedia_certificates (encyclopedia_id, created_at desc);
create index if not exists encyclopedia_certificates_member on public.encyclopedia_certificates (membership_id);

/* Tashkilot ichidagi ball. Global `point_ledger` va reytingga ALOQASI YO'Q. */
create table if not exists public.encyclopedia_point_entries (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete restrict,
  membership_id uuid not null references public.encyclopedia_memberships (id) on delete cascade,
  points integer not null check (points <> 0 and abs(points) <= 10000),
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists encyclopedia_point_entries_member on public.encyclopedia_point_entries (membership_id, created_at desc);
create index if not exists encyclopedia_point_entries_enc on public.encyclopedia_point_entries (encyclopedia_id, created_at desc);

create table if not exists public.encyclopedia_audit_logs (
  id bigint generated always as identity primary key,
  encyclopedia_id uuid references public.encyclopedias (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  actor_kind text not null default 'system' check (actor_kind in ('super_admin', 'org_admin', 'member', 'telegram', 'system')),
  action text not null check (char_length(action) between 3 and 120),
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists encyclopedia_audit_logs_enc on public.encyclopedia_audit_logs (encyclopedia_id, created_at desc);
create index if not exists encyclopedia_audit_logs_time on public.encyclopedia_audit_logs (created_at desc);

create or replace function public.encyclopedia_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Bu jurnal faqat qo‘shish uchun' using errcode = '42501';
end;
$$;
/* FK `on delete set null` jurnaldagi aktyorni bo'shata olishi kerak, shuning uchun faqat mazmun himoyalanadi. */
create or replace trigger trg_encyclopedia_audit_append_only before update of action, entity_type, entity_id, details, created_at, actor_kind
  on public.encyclopedia_audit_logs for each row execute function public.encyclopedia_append_only();
create or replace trigger trg_encyclopedia_points_append_only before update of points, reason, membership_id, encyclopedia_id
  on public.encyclopedia_point_entries for each row execute function public.encyclopedia_append_only();

-- ---------- Tenant yaxlitligi ----------

/* A'zolikka bog'langan yozuv o'sha tenantniki bo'lishi shart. */
create or replace function public.encyclopedia_same_tenant()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  -- Faqat bog'lanish o'zgarganda: shaxs o'chirilayotganda FK `set null` lari ketma-ket keladi.
  if new.membership_id is not null and (tg_op = 'INSERT' or new.membership_id is distinct from old.membership_id) and not exists (
    select 1 from encyclopedia_memberships m where m.id = new.membership_id and m.encyclopedia_id = new.encyclopedia_id
  ) then
    raise exception 'A’zolik boshqa ensiklopediyaga tegishli' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.encyclopedia_id is distinct from new.encyclopedia_id then
    raise exception 'Yozuvni boshqa ensiklopediyaga ko‘chirib bo‘lmaydi' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger trg_enc_articles_tenant before insert or update on public.encyclopedia_articles for each row execute function public.encyclopedia_same_tenant();
create or replace trigger trg_enc_certificates_tenant before insert or update on public.encyclopedia_certificates for each row execute function public.encyclopedia_same_tenant();
create or replace trigger trg_enc_points_tenant before insert on public.encyclopedia_point_entries for each row execute function public.encyclopedia_same_tenant();
create or replace trigger trg_enc_applications_tenant before insert or update on public.encyclopedia_applications for each row execute function public.encyclopedia_same_tenant();
create or replace trigger trg_enc_articles_updated before update on public.encyclopedia_articles for each row execute function public.set_updated_at();
create or replace trigger trg_enc_events_updated before update on public.encyclopedia_events for each row execute function public.set_updated_at();
create or replace trigger trg_enc_certificates_updated before update on public.encyclopedia_certificates for each row execute function public.set_updated_at();

create or replace function public.encyclopedia_content_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end;
$$;
create or replace trigger trg_enc_articles_stamp before insert or update on public.encyclopedia_articles for each row execute function public.encyclopedia_content_stamp();

create or replace function public.encyclopedia_points_apply()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  update encyclopedia_memberships set points = points + new.points where id = new.membership_id;
  return null;
end;
$$;
create or replace trigger trg_enc_points_apply after insert on public.encyclopedia_point_entries for each row execute function public.encyclopedia_points_apply();

-- ---------- Core bilan sinxron ----------

/* Yangi nomzod qaysi tenant anketasidan kelganini O'ZI biladi — chaqiruvchi parametri emas. */
create or replace function public.candidates_set_origin_encyclopedia()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if new.source_intake_id is not null then
    new.origin_encyclopedia_id := coalesce(
      (select i.encyclopedia_id from candidate_intakes i where i.id = new.source_intake_id), new.origin_encyclopedia_id);
  end if;
  return new;
end;
$$;
create or replace trigger trg_candidates_a_origin_encyclopedia before insert on public.candidates
  for each row execute function public.candidates_set_origin_encyclopedia();

/*
 * Tashkilot orqali kelgan profil Liderlar.uz da faqat asosiy tenantga
 * alohida a'zolik tasdiqlangandan keyin nashr etiladi. Asosiy tenant
 * nomzodlariga bu shart umuman tegmaydi.
 */
create or replace function public.candidates_block_foreign_publish()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if new.status = 'published'
     and new.origin_encyclopedia_id <> public.primary_encyclopedia_id()
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and not exists (
       select 1 from encyclopedia_memberships m
       where m.candidate_id = new.id and m.encyclopedia_id = public.primary_encyclopedia_id() and m.status = 'approved'
     ) then
    raise exception 'Bu profil tashkilot ensiklopediyasidan. Liderlar.uz da nashr etishdan oldin asosiy a’zolik tasdiqlanishi kerak' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger trg_candidates_block_foreign_publish before insert or update of status on public.candidates
  for each row execute function public.candidates_block_foreign_publish();

/*
 * Asosiy tenant a'zoligi nomzod holatiga ergashadi. Xato HECH QACHON
 * core yozuvni to'xtatmaydi: a'zolik — hosila ma'lumot, uni
 * `encyclopedia_backfill_primary` istalgan payt tiklaydi.
 */
create or replace function public.candidates_sync_memberships()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  begin
    if new.status = 'published' and new.deleted_at is null then
      insert into encyclopedia_memberships
        (encyclopedia_id, candidate_id, profile_id, status, is_published, published_at, source, joined_at)
      values (primary_encyclopedia_id(), new.id,
        (select p.id from profiles p where p.id = new.user_id and not exists (
          select 1 from encyclopedia_memberships x where x.encyclopedia_id = primary_encyclopedia_id() and x.profile_id = p.id)),
        'approved', true,
        coalesce(new.published_at, now()), 'sync', coalesce(new.published_at, new.created_at, now()))
      on conflict (encyclopedia_id, candidate_id) where candidate_id is not null
      do update set status = 'approved', is_published = true, published_at = coalesce(encyclopedia_memberships.published_at, excluded.published_at)
      where not encyclopedia_memberships.is_published;
    else
      update encyclopedia_memberships set is_published = false
      where encyclopedia_id = primary_encyclopedia_id() and candidate_id = new.id and is_published;
    end if;
    if new.user_id is not null then
      update encyclopedia_memberships m set profile_id = new.user_id
      where m.candidate_id = new.id and m.profile_id is null
        and exists (select 1 from profiles p where p.id = new.user_id)
        and not exists (select 1 from encyclopedia_memberships x where x.encyclopedia_id = m.encyclopedia_id and x.profile_id = new.user_id);
    end if;
  exception when others then
    raise warning 'Asosiy a’zolik yangilanmadi (nomzod %): %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
create or replace trigger trg_candidates_sync_memberships after insert or update of status, deleted_at, user_id on public.candidates
  for each row execute function public.candidates_sync_memberships();

/*
 * Nomzod anketani yuborganda tashkilot arizasi SHU TRANZAKSIYADA "yangi"
 * bo'ladi: anketa yuborilgan, ariza esa "havola yuborilgan" bo'lib qolmaydi.
 */
create or replace function public.candidate_intakes_sync_application()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  update encyclopedia_applications set status = 'submitted', submitted_at = coalesce(new.submitted_at, now()), consent_at = case when new.consent_given then coalesce(new.consent_at, now()) end,
    contact_phone = left(new.phone_e164, 40), contact_telegram = left(new.telegram_username, 64), full_name = left(new.full_name, 160)
  where intake_id = new.id and encyclopedia_id = new.encyclopedia_id and status in ('link_sent', 'needs_info');
  return null;
end;
$$;
create or replace trigger trg_candidate_intakes_sync_application after update of status on public.candidate_intakes
  for each row when (new.encyclopedia_id <> '00000000-0000-4000-8000-000000000001' and new.status = 'submitted' and old.status is distinct from 'submitted')
  execute function public.candidate_intakes_sync_application();

/*
 * BACKFILL. `p_dry_run = true` hech narsa yozmaydi, faqat qamrovni aytadi.
 * Takror ishga tushirish xavfsiz: mavjud a'zolikka tegmaydi.
 */
create or replace function public.encyclopedia_backfill_primary(p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare
  v_eligible integer; v_existing integer; v_dup_accounts integer; v_inserted integer := 0;
begin
  select count(*) into v_eligible from candidates where status = 'published' and deleted_at is null;
  select count(*) into v_existing from encyclopedia_memberships m join candidates c on c.id = m.candidate_id
    where m.encyclopedia_id = primary_encyclopedia_id() and c.status = 'published' and c.deleted_at is null;
  -- Bitta akkauntga bir nechta profil bog'langan holat: a'zolik profil bo'yicha ochiladi, akkaunt bittasiga yoziladi.
  select count(*) into v_dup_accounts from (
    select user_id from candidates where status = 'published' and deleted_at is null and user_id is not null
    group by user_id having count(*) > 1) d;
  if not p_dry_run then
    insert into encyclopedia_memberships
      (encyclopedia_id, candidate_id, profile_id, status, is_published, published_at, source, joined_at)
    select primary_encyclopedia_id(), c.id,
      case when p.id is not null and row_number() over (partition by c.user_id order by c.created_at, c.id) = 1
        and not exists (select 1 from encyclopedia_memberships x where x.encyclopedia_id = primary_encyclopedia_id() and x.profile_id = c.user_id)
        then c.user_id end,
      'approved', true, coalesce(c.published_at, c.created_at), 'backfill', coalesce(c.published_at, c.created_at)
    from candidates c left join profiles p on p.id = c.user_id
    where c.status = 'published' and c.deleted_at is null
      and not exists (select 1 from encyclopedia_memberships m where m.encyclopedia_id = primary_encyclopedia_id() and m.candidate_id = c.id)
    on conflict do nothing;
    get diagnostics v_inserted = row_count;
  end if;
  return jsonb_build_object('dry_run', p_dry_run, 'eligible', v_eligible, 'already_present', v_existing,
    'to_insert', v_eligible - v_existing, 'inserted', v_inserted, 'accounts_with_several_profiles', v_dup_accounts);
end;
$$;
