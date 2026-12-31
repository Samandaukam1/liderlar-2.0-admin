-- ============================================================
-- Liderlar 3.0 — KO'P TENANTLI ENSIKLOPEDIYALAR: asosiy sxema
--
-- XAVFSIZLIK MODELI
--   * Tashkilot adminlari `user_roles` ga HECH QACHON qo'shilmaydi.
--     `is_admin()` har qanday `user_roles` qatorini "platforma admini"
--     deb biladi va butun bazani o'qishga ruxsat beradi. Ular uchun
--     alohida zanjir bor: encyclopedia_admins -> encyclopedia_roles ->
--     encyclopedia_role_permissions.
--   * Har bir tenant yozuvida NOT NULL `encyclopedia_id` bor va RLS
--     uni `encyclopedia_ids_with(<ruxsat>)` bilan solishtiradi.
--   * Holat, rol, ball va tasdiqlash ustunlariga `authenticated` ning
--     to'g'ridan-to'g'ri yozish huquqi yo'q — faqat RPC orqali.
--
-- MAVJUD TIZIM
--   * Liderlar.uz o'zgarmas UUID li ASOSIY tenant bo'ladi.
--   * Core jadvallarga ustun KONSTANT default bilan qo'shiladi: Postgres
--     buni jadvalni qayta yozmasdan bajaradi va barcha eski qatorlar
--     darhol asosiy tenantga tegishli bo'ladi.
--
-- Additive va idempotent: DROP TABLE / TRUNCATE / DELETE yo'q.
-- ============================================================

set local lock_timeout = '8s';

-- ---------- Ma'lumotnomalar ----------

create table if not exists public.encyclopedia_types (
  slug text primary key check (slug ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  sort_order integer not null default 100,
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

insert into public.encyclopedia_types (slug, name, sort_order, is_system) values
  ('platform', 'Liderlar platformasi', 0, true),
  ('university', 'Universitet', 10, true),
  ('school', 'Maktab', 20, true),
  ('academy', 'Akademiya', 30, true),
  ('lyceum', 'Litsey', 40, true),
  ('college', 'Kollej', 50, true),
  ('technical_school', 'Texnikum', 60, true),
  ('diplomatic_club', 'Diplomatik klub', 70, true),
  ('training_center', 'O‘quv markazi', 80, true),
  ('youth_organization', 'Yoshlar tashkiloti', 90, true),
  ('international_organization', 'Xalqaro tashkilot', 100, true),
  ('education_program', 'Ta’lim dasturi', 110, true),
  ('independent_project', 'Mustaqil loyiha', 120, true),
  ('other', 'Boshqa tashkilot', 900, true)
on conflict (slug) do nothing;

-- Tizim subdomenlari va slug sifatida olib bo'lmaydigan nomlar.
create table if not exists public.encyclopedia_reserved_slugs (
  slug text primary key,
  reason text not null default 'system'
);

insert into public.encyclopedia_reserved_slugs (slug) values
  ('www'), ('admin'), ('api'), ('app'), ('mail'), ('smtp'), ('imap'), ('pop'), ('ftp'), ('ns1'), ('ns2'),
  ('dns'), ('cdn'), ('static'), ('assets'), ('media'), ('img'), ('images'), ('files'), ('storage'),
  ('auth'), ('login'), ('kirish'), ('kabinet'), ('account'), ('accounts'), ('akkaunt'), ('sso'),
  ('dashboard'), ('panel'), ('root'), ('system'), ('support'), ('help'), ('yordam'), ('status'),
  ('blog'), ('docs'), ('dev'), ('test'), ('staging'), ('preview'), ('demo'), ('beta'), ('vercel'),
  ('supabase'), ('webhook'), ('telegram'), ('bot'), ('pay'), ('payment'), ('tolov'), ('billing'),
  ('security'), ('abuse'), ('postmaster'), ('webmaster'), ('hostmaster'), ('autoconfig'),
  ('autodiscover'), ('liderlar'), ('lider'), ('mehr'), ('mehr365'), ('vip'), ('ifm'), ('ariza'),
  ('reyting'), ('jurnal'), ('anketa'), ('tashkilot'), ('ensiklopediya'), ('official'), ('rasmiy')
on conflict (slug) do nothing;

-- ---------- Tenant ----------

create table if not exists public.encyclopedias (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and slug !~ '--'),
  name text not null check (char_length(btrim(name)) between 3 and 200),
  short_name text not null check (char_length(btrim(short_name)) between 2 and 60),
  type_slug text not null references public.encyclopedia_types (slug) on update cascade,
  country_code text not null default 'UZ' check (country_code ~ '^[A-Z]{2}$'),
  region text check (region is null or char_length(region) <= 120),
  description text not null default '' check (char_length(description) <= 5000),
  website_url text check (website_url is null or website_url ~ '^https?://'),
  public_email text check (public_email is null or char_length(public_email) <= 200),
  public_phone text check (public_phone is null or char_length(public_phone) <= 40),
  address text check (address is null or char_length(address) <= 300),
  socials jsonb not null default '{}'::jsonb
    check (jsonb_typeof(socials) = 'object' and pg_column_size(socials) < 4096),
  status text not null default 'draft'
    check (status in ('draft', 'pending_review', 'active', 'suspended', 'archived')),
  status_reason text check (status_reason is null or char_length(status_reason) <= 1000),
  status_changed_at timestamptz,
  is_primary boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Asosiy tenantni to'xtatib yoki arxivlab bo'lmaydi.
  constraint encyclopedias_primary_stays_active check (not is_primary or status = 'active')
);

create unique index if not exists encyclopedias_single_primary on public.encyclopedias (is_primary) where is_primary;
create index if not exists encyclopedias_status_idx on public.encyclopedias (status, created_at desc);
create index if not exists encyclopedias_type_idx on public.encyclopedias (type_slug);

create or replace trigger trg_encyclopedias_updated before update on public.encyclopedias
  for each row execute function public.set_updated_at();

insert into public.encyclopedias (id, slug, name, short_name, type_slug, status, is_primary, website_url, description)
values (
  '00000000-0000-4000-8000-000000000001', 'liderlar', 'Liderlar.uz ensiklopediyasi', 'Liderlar.uz',
  'platform', 'active', true, 'https://liderlar.uz',
  'O‘zbekistonning faol, iqtidorli va yetakchi yoshlari ensiklopediyasi.'
)
on conflict (id) do nothing;

create or replace function public.primary_encyclopedia_id()
returns uuid language sql immutable parallel safe set search_path = ''
as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;

/* Slug tekshiruvi: rezerv nomlar faqat asosiy tenantga ruxsat etiladi. */
create or replace function public.encyclopedias_guard()
returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if not new.is_primary and exists (select 1 from encyclopedia_reserved_slugs r where r.slug = new.slug) then
    raise exception 'Bu manzil tizim uchun band qilingan: %', new.slug using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if old.is_primary is distinct from new.is_primary then
      raise exception 'Asosiy ensiklopediya belgisini o‘zgartirib bo‘lmaydi' using errcode = '42501';
    end if;
    if old.is_primary and old.slug is distinct from new.slug then
      raise exception 'Asosiy ensiklopediya slugini o‘zgartirib bo‘lmaydi' using errcode = '42501';
    end if;
    if old.status is distinct from new.status then
      new.status_changed_at := now();
    end if;
  end if;
  return new;
end;
$$;

create or replace trigger trg_encyclopedias_guard before insert or update on public.encyclopedias
  for each row execute function public.encyclopedias_guard();

/* Mas'ul shaxs — hech qachon ommaviy emas, shuning uchun alohida jadval. */
create table if not exists public.encyclopedia_private_details (
  encyclopedia_id uuid primary key references public.encyclopedias (id) on delete cascade,
  contact_name text check (contact_name is null or char_length(contact_name) <= 160),
  contact_position text check (contact_position is null or char_length(contact_position) <= 160),
  contact_email text check (contact_email is null or char_length(contact_email) <= 200),
  contact_phone text check (contact_phone is null or char_length(contact_phone) <= 40),
  contact_telegram text check (contact_telegram is null or char_length(contact_telegram) <= 64),
  internal_note text check (internal_note is null or char_length(internal_note) <= 4000),
  updated_at timestamptz not null default now()
);

-- ---------- Rollar va ruxsatlar ----------

create table if not exists public.encyclopedia_permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  label text not null,
  group_label text not null,
  sort_order integer not null default 100
);

insert into public.encyclopedia_permissions (key, label, group_label, sort_order) values
  ('dashboard.view', 'Dashboardni ko‘rish', 'Umumiy', 10),
  ('settings.manage', 'Tashkilot ma’lumotlarini tahrirlash', 'Umumiy', 20),
  ('statistics.view', 'Statistikani ko‘rish', 'Umumiy', 30),
  ('audit.view', 'Faoliyat tarixini ko‘rish', 'Umumiy', 40),
  ('members.view', 'A’zolarni ko‘rish', 'A’zolar', 110),
  ('members.manage', 'A’zolik ma’lumotlarini tahrirlash', 'A’zolar', 120),
  ('members.publish', 'A’zoni nashr qilish va holatini o‘zgartirish', 'A’zolar', 130),
  ('applications.view', 'Arizalarni ko‘rish', 'Arizalar', 210),
  ('applications.link', 'Anketa havolasi yaratish', 'Arizalar', 220),
  ('applications.review', 'Arizani tasdiqlash yoki rad etish', 'Arizalar', 230),
  ('articles.view', 'Maqolalarni ko‘rish', 'Kontent', 310),
  ('articles.manage', 'Maqola yozish va tahrirlash', 'Kontent', 320),
  ('articles.publish', 'Maqolani nashr qilish', 'Kontent', 330),
  ('events.view', 'Tadbirlarni ko‘rish', 'Kontent', 340),
  ('events.manage', 'Tadbirlarni boshqarish', 'Kontent', 350),
  ('certificates.view', 'Sertifikatlarni ko‘rish', 'Kontent', 360),
  ('certificates.manage', 'Sertifikat berish va bekor qilish', 'Kontent', 370),
  ('rankings.view', 'Reytingni ko‘rish', 'Reyting', 410),
  ('rankings.manage', 'Ball berish', 'Reyting', 420),
  ('branding.view', 'Brendlashni ko‘rish', 'Sayt', 510),
  ('branding.manage', 'Brendlash qoralamasini tahrirlash', 'Sayt', 520),
  ('branding.publish', 'Brendlashni nashr qilish', 'Sayt', 530),
  ('modules.view', 'Modullarni ko‘rish', 'Sayt', 540),
  ('modules.manage', 'Modullarni yoqish va o‘chirish', 'Sayt', 550),
  ('domains.view', 'Domenlarni ko‘rish', 'Sayt', 560),
  ('domains.manage', 'Domen qo‘shish', 'Sayt', 570),
  ('admins.view', 'Administratorlarni ko‘rish', 'Administratorlar', 610),
  ('admins.manage', 'Administratorlarni boshqarish', 'Administratorlar', 620)
on conflict (key) do nothing;

create table if not exists public.encyclopedia_roles (
  slug text primary key check (slug ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text,
  -- Vakolat darajasi: o'zidan past darajadagini boshqara oladi, teng yoki yuqorisini emas.
  rank integer not null check (rank between 1 and 100),
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.encyclopedia_roles (slug, name, description, rank, is_system) values
  ('owner', 'Ensiklopediya egasi', 'Tashkilot panelidagi barcha amallar.', 100, true),
  ('admin', 'Ensiklopediya admini', 'Kundalik boshqaruv, administratorlardan tashqari hammasi.', 80, true),
  ('editor', 'Muharrir', 'A’zolar, maqolalar va tadbirlar.', 50, true),
  ('moderator', 'Moderator', 'Arizalarni qabul qilish va tekshirish.', 40, true),
  ('analyst', 'Tahlilchi', 'Faqat ko‘rish va statistika.', 20, true)
on conflict (slug) do nothing;

create table if not exists public.encyclopedia_role_permissions (
  role_slug text not null references public.encyclopedia_roles (slug) on delete cascade,
  permission_key text not null references public.encyclopedia_permissions (key) on delete cascade,
  primary key (role_slug, permission_key)
);

insert into public.encyclopedia_role_permissions (role_slug, permission_key)
select 'owner', key from public.encyclopedia_permissions
union all
select 'admin', key from public.encyclopedia_permissions where key not in ('admins.manage', 'domains.manage')
union all
select 'editor', unnest(array['dashboard.view','members.view','members.manage','applications.view','articles.view',
  'articles.manage','articles.publish','events.view','events.manage','certificates.view','rankings.view','statistics.view'])
union all
select 'moderator', unnest(array['dashboard.view','members.view','applications.view','applications.link',
  'applications.review','events.view','articles.view'])
union all
select 'analyst', key from public.encyclopedia_permissions
  where key like '%.view' and key not in ('admins.view', 'audit.view')
on conflict do nothing;

create table if not exists public.encyclopedia_admins (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_slug text not null references public.encyclopedia_roles (slug) on update cascade,
  status text not null default 'active' check (status in ('active', 'disabled')),
  telegram_id bigint,
  telegram_username text,
  telegram_linked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (encyclopedia_id, user_id)
);
create index if not exists encyclopedia_admins_user_idx on public.encyclopedia_admins (user_id) where status = 'active';
create unique index if not exists encyclopedia_admins_telegram_idx
  on public.encyclopedia_admins (encyclopedia_id, telegram_id) where telegram_id is not null;
create index if not exists encyclopedia_admins_telegram_lookup
  on public.encyclopedia_admins (telegram_id) where telegram_id is not null and status = 'active';
create or replace trigger trg_encyclopedia_admins_updated before update on public.encyclopedia_admins
  for each row execute function public.set_updated_at();

create table if not exists public.encyclopedia_admin_invites (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_slug text not null references public.encyclopedia_roles (slug) on update cascade,
  token_hash text not null unique check (char_length(token_hash) = 64),
  expires_at timestamptz not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
create index if not exists encyclopedia_admin_invites_enc_idx on public.encyclopedia_admin_invites (encyclopedia_id, created_at desc);

/* Bir martalik "Telegram botni ulash" kaliti. */
create table if not exists public.encyclopedia_telegram_links (
  token_hash text primary key check (char_length(token_hash) = 64),
  admin_id uuid not null references public.encyclopedia_admins (id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- Modullar ----------

create table if not exists public.encyclopedia_module_registry (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null,
  description text not null default '',
  -- ready   — tenant saytida ishlaydi, yoqish mumkin
  -- planned — hali qurilmagan: faqat "tez kunda" deb belgilanadi
  -- locked  — hech kimga ochilmaydi (IFM)
  availability text not null check (availability in ('ready', 'planned', 'locked')),
  default_state text not null default 'disabled' check (default_state in ('enabled', 'disabled', 'coming_soon')),
  sort_order integer not null default 100
);

insert into public.encyclopedia_module_registry (key, name, description, availability, default_state, sort_order) values
  ('candidates', 'Yetakchilar katalogi', 'Tasdiqlangan va nashr qilingan a’zolar ro‘yxati.', 'ready', 'enabled', 10),
  ('biographies', 'Biografik sahifalar', 'Har bir a’zoning alohida sahifasi.', 'ready', 'enabled', 20),
  ('applications', 'Arizalar', 'Saytdan va kabinetdan a’zolik arizasi.', 'ready', 'enabled', 30),
  ('articles', 'Maqolalar', 'Tashkilot maqolalari va yangiliklari.', 'ready', 'enabled', 40),
  ('events', 'Tadbirlar', 'Kelgusi va o‘tgan tadbirlar.', 'ready', 'disabled', 50),
  ('rankings', 'Reytinglar', 'Tashkilot ichidagi ball va o‘rinlar.', 'ready', 'disabled', 60),
  ('certificates', 'Sertifikatlar', 'Kod orqali tekshiriladigan sertifikatlar.', 'ready', 'disabled', 70),
  ('statistics', 'Statistika', 'Ochiq umumiy ko‘rsatkichlar.', 'ready', 'enabled', 80),
  ('cabinet', 'Shaxsiy kabinet', 'Yagona Liderlar kabinetiga o‘tish.', 'ready', 'enabled', 90),
  ('mehr365', 'MEHR 365+', 'Hozircha faqat Liderlar.uz da ishlaydi.', 'planned', 'disabled', 100),
  ('podcasts', 'Podkastlar', 'Hozircha faqat Liderlar.uz da ishlaydi.', 'planned', 'disabled', 110),
  ('journals', 'Jurnallar', 'Hozircha faqat Liderlar.uz da ishlaydi.', 'planned', 'disabled', 120),
  ('vip', 'VIP imkoniyatlari', 'VIP — global huquq, uni tashkilot bera olmaydi.', 'planned', 'disabled', 130),
  ('referral', 'Referral', 'Hozircha faqat Liderlar.uz da ishlaydi.', 'planned', 'disabled', 140),
  ('ifm', 'IFM — Ijtimoiy faollik moduli', 'Kelajakdagi modul. Faollashtirilmaydi.', 'locked', 'disabled', 900)
on conflict (key) do nothing;

create table if not exists public.encyclopedia_modules (
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete cascade,
  module_key text not null references public.encyclopedia_module_registry (key),
  state text not null default 'disabled' check (state in ('enabled', 'disabled', 'coming_soon')),
  -- Super admin modulni tashkilotga ochganmi. Ochilmagan modulni tashkilot yoqa olmaydi.
  is_granted boolean not null default true,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (encyclopedia_id, module_key)
);

create or replace function public.encyclopedia_modules_guard()
returns trigger language plpgsql security definer set search_path = 'public' as $$
declare
  v_availability text;
begin
  select availability into v_availability from encyclopedia_module_registry where key = new.module_key;
  if v_availability = 'locked' and new.state <> 'disabled' then
    raise exception 'Bu modul hali ochilmagan: %', new.module_key using errcode = '23514';
  end if;
  if v_availability = 'planned' and new.state = 'enabled' then
    raise exception 'Bu modul tashkilotlar uchun hali tayyor emas: %', new.module_key using errcode = '23514';
  end if;
  if not new.is_granted then
    new.state := 'disabled';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create or replace trigger trg_encyclopedia_modules_guard before insert or update on public.encyclopedia_modules
  for each row execute function public.encyclopedia_modules_guard();

-- ---------- Brendlash ----------

create table if not exists public.encyclopedia_branding (
  encyclopedia_id uuid primary key references public.encyclopedias (id) on delete cascade,
  draft jsonb not null default '{}'::jsonb check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) < 65536),
  draft_updated_at timestamptz not null default now(),
  draft_updated_by uuid references auth.users (id) on delete set null,
  published jsonb check (published is null or jsonb_typeof(published) = 'object'),
  published_version integer not null default 0,
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null
);

create table if not exists public.encyclopedia_branding_versions (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete cascade,
  version integer not null,
  config jsonb not null,
  restored_from integer,
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now(),
  unique (encyclopedia_id, version)
);

create table if not exists public.encyclopedia_preview_tokens (
  token_hash text primary key check (char_length(token_hash) = 64),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists encyclopedia_preview_tokens_exp on public.encyclopedia_preview_tokens (expires_at);

-- ---------- Domenlar ----------

create table if not exists public.encyclopedia_domains (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid not null references public.encyclopedias (id) on delete cascade,
  hostname text not null check (
    hostname = lower(hostname) and char_length(hostname) <= 253
    and hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$'),
  kind text not null check (kind in ('subdomain', 'custom')),
  status text not null default 'pending' check (status in ('pending', 'active', 'failed', 'disabled')),
  is_primary boolean not null default false,
  redirect_to_primary boolean not null default false,
  verification_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  dns_verified_at timestamptz,
  routing_verified_at timestamptz,
  ssl_status text not null default 'pending' check (ssl_status in ('pending', 'issued', 'failed')),
  last_checked_at timestamptz,
  last_error text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (encyclopedia_id, hostname),
  constraint encyclopedia_domains_primary_active check (not is_primary or status = 'active'),
  constraint encyclopedia_domains_active_verified check (status <> 'active' or dns_verified_at is not null)
);
-- Kutilayotgan yozuv domenni band qilib qo'ya olmaydi; FAOL domen esa faqat bitta tenantniki.
create unique index if not exists encyclopedia_domains_active_host on public.encyclopedia_domains (hostname) where status = 'active';
create unique index if not exists encyclopedia_domains_one_primary on public.encyclopedia_domains (encyclopedia_id) where is_primary;
create or replace trigger trg_encyclopedia_domains_updated before update on public.encyclopedia_domains
  for each row execute function public.set_updated_at();

create or replace function public.encyclopedia_domains_guard()
returns trigger language plpgsql security definer set search_path = 'public' as $$
declare
  v_root constant text := 'liderlar.uz';
  v_label text;
begin
  if tg_op = 'UPDATE' and (old.hostname <> new.hostname or old.kind <> new.kind
     or old.encyclopedia_id <> new.encyclopedia_id or old.verification_token <> new.verification_token) then
    raise exception 'Domen yozuvining asosiy maydonlari o‘zgarmaydi' using errcode = '42501';
  end if;
  if new.hostname = v_root or new.hostname like '%.vercel.app' or new.hostname like '%.supabase.co' then
    raise exception 'Bu domen tizimga tegishli' using errcode = '23514';
  end if;
  if new.kind = 'custom' and new.hostname like '%.' || v_root then
    raise exception 'liderlar.uz subdomenini faqat platforma rezerv qiladi' using errcode = '23514';
  end if;
  if new.kind = 'subdomain' then
    if new.hostname not like '%.' || v_root then
      raise exception 'Subdomen liderlar.uz ostida bo‘lishi kerak' using errcode = '23514';
    end if;
    v_label := left(new.hostname, char_length(new.hostname) - char_length(v_root) - 1);
    if v_label like '%.%' or exists (select 1 from encyclopedia_reserved_slugs r where r.slug = v_label) then
      raise exception 'Bu subdomen band qilingan: %', v_label using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create or replace trigger trg_encyclopedia_domains_guard before insert or update on public.encyclopedia_domains
  for each row execute function public.encyclopedia_domains_guard();

-- ---------- Tashkilot vakili anketasi ----------

create table if not exists public.encyclopedia_onboarding_links (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(btrim(label)) between 2 and 160),
  token_hash text not null unique check (char_length(token_hash) = 64),
  token_prefix text not null,
  status text not null default 'active'
    check (status in ('active', 'submitted', 'needs_info', 'approved', 'rejected', 'revoked', 'expired')),
  expires_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 65536),
  encyclopedia_id uuid references public.encyclopedias (id) on delete set null,
  use_count integer not null default 0,
  last_used_at timestamptz,
  submitted_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists encyclopedia_onboarding_links_status on public.encyclopedia_onboarding_links (status, created_at desc);
create or replace trigger trg_encyclopedia_onboarding_updated before update on public.encyclopedia_onboarding_links
  for each row execute function public.set_updated_at();

create table if not exists public.encyclopedia_files (
  id uuid primary key default gen_random_uuid(),
  encyclopedia_id uuid references public.encyclopedias (id) on delete cascade,
  onboarding_link_id uuid references public.encyclopedia_onboarding_links (id) on delete cascade,
  kind text not null check (kind in ('logo', 'logo_dark', 'favicon', 'banner', 'og_image', 'cover', 'document')),
  bucket text not null,
  path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (bucket, path),
  check (encyclopedia_id is not null or onboarding_link_id is not null)
);
create index if not exists encyclopedia_files_enc_idx on public.encyclopedia_files (encyclopedia_id);
create index if not exists encyclopedia_files_link_idx on public.encyclopedia_files (onboarding_link_id);

-- ---------- Core jadvallarni tenantga bog'lash ----------

alter table public.candidate_intakes add column if not exists encyclopedia_id uuid not null
  default '00000000-0000-4000-8000-000000000001' references public.encyclopedias (id);
alter table public.candidates add column if not exists origin_encyclopedia_id uuid not null
  default '00000000-0000-4000-8000-000000000001' references public.encyclopedias (id);

create index if not exists candidate_intakes_encyclopedia_idx on public.candidate_intakes (encyclopedia_id, created_at desc);
create index if not exists candidates_origin_encyclopedia_idx on public.candidates (origin_encyclopedia_id)
  where origin_encyclopedia_id <> '00000000-0000-4000-8000-000000000001';

comment on column public.candidate_intakes.encyclopedia_id is 'Anketa qaysi ensiklopediyaga tegishli. Server belgilaydi, mijoz parametri emas.';
comment on column public.candidates.origin_encyclopedia_id is 'Profil qaysi ensiklopediya orqali yaratilgan. Asosiy bo‘lmasa profil Liderlar.uz da avtomatik nashr etilmaydi.';

/*
 * TASHKILOT ANKETASI ASOSIY NASHR QUVURIGA TUSHMAYDI.
 * To'lov savoli, nashr navbati va Telegram kanal posti faqat Liderlar.uz
 * uchun. Ilova filtri unutilsa ham baza bunga yo'l qo'ymaydi.
 */
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'candidate_intakes_tenant_outside_core_pipeline') then
    alter table public.candidate_intakes add constraint candidate_intakes_tenant_outside_core_pipeline check (
      encyclopedia_id = '00000000-0000-4000-8000-000000000001'
      or (payment_status = 'unknown' and post_pipeline_status is null and payment_ask_count = 0)
    );
  end if;
end $$;

create or replace function public.set_post_pipeline_schedule()
returns trigger language plpgsql as $$
begin
  if new.encyclopedia_id <> '00000000-0000-4000-8000-000000000001' then
    return new;
  end if;
  if new.submitted_at is not null
     and (old.submitted_at is null or old.submitted_at is distinct from new.submitted_at)
  then
    new.post_pipeline_process_after := new.submitted_at + interval '2 hours';
    if new.post_pipeline_status is null then
      new.post_pipeline_status := 'pending';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.candidate_intakes_tenant_is_fixed()
returns trigger language plpgsql set search_path = 'public' as $$
begin
  if old.encyclopedia_id is distinct from new.encyclopedia_id then
    raise exception 'Anketaning ensiklopediyasini o‘zgartirib bo‘lmaydi' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger trg_candidate_intakes_tenant_fixed before update of encyclopedia_id on public.candidate_intakes
  for each row execute function public.candidate_intakes_tenant_is_fixed();

/* Tahririyat CRM ro'yxatlari faqat Liderlar.uz anketalarini ko'rsatadi. */
create or replace view public.candidate_intake_crm
  with (security_invoker = true) as
select i.id, i.full_name, i.telegram_username, i.status, i.submitted_at, i.created_at, i.published_at,
  i.deleted_at, i.candidate_id,
  ((c.id is not null) and (c.status = 'published'::text) and (c.deleted_at is null)) as article_live,
  i.payment_status, i.post_pipeline_status, i.post_pipeline_error, i.post_pipeline_started_at,
  i.post_pipeline_process_after
from public.candidate_intakes i
left join public.candidates c on c.id = i.candidate_id
where i.encyclopedia_id = '00000000-0000-4000-8000-000000000001';
