-- ============================================================
-- Tenant izolyatsiyasi, eskalatsiya va idempotentlik.
-- Hammasi BITTA tranzaksiyada va oxirida ROLLBACK: hech narsa qolmaydi.
--   psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/encyclopedia_isolation.sql
-- ============================================================
begin;

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform set_config('role', 'service_role', true);
end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
end $$;
create function pg_temp.ok(p_name text, p_cond boolean) returns void language plpgsql as $$
begin if p_cond is not true then raise exception 'YIQILDI: %', p_name; end if; raise notice 'ok - %', p_name; end $$;
/* Buyruq rad etilishi yoki 0 qatorga tegishi kerak. */
create function pg_temp.denied(p_name text, p_sql text) returns void language plpgsql as $$
declare n integer;
begin
  begin execute p_sql; get diagnostics n = row_count;
  exception when insufficient_privilege or check_violation or invalid_parameter_value or unique_violation or no_data_found then
    raise notice 'ok - % (rad: %)', p_name, sqlerrm; return; end;
  if n > 0 then raise exception 'YIQILDI: % — % qatorga ta’sir qildi', p_name, n; end if;
  raise notice 'ok - % (0 qator)', p_name;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ---------- Tayyorgarlik ----------
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-000000000001', 'super@test.invalid', now(), '{"full_name":"Super Admin"}'),
  ('a0000000-0000-4000-8000-00000000000a', 'owner-a@test.invalid', now(), '{"full_name":"Ega A"}'),
  ('a0000000-0000-4000-8000-00000000000b', 'owner-b@test.invalid', now(), '{"full_name":"Ega B"}'),
  ('a0000000-0000-4000-8000-0000000000aa', 'mod-a@test.invalid', now(), '{"full_name":"Moderator A"}'),
  ('a0000000-0000-4000-8000-0000000000cc', 'person@test.invalid', now(), '{"full_name":"Talaba Bitta"}');
insert into public.user_roles (user_id, role_id) select 'a0000000-0000-4000-8000-000000000001', id from public.roles where slug = 'super_admin';
insert into public.candidates (id, slug, full_name, status, user_id, phone, short_bio) values
  ('c0000000-0000-4000-8000-000000000001', 'test-talaba-bitta', 'Talaba Bitta', 'published', 'a0000000-0000-4000-8000-0000000000cc', '+998901112233', 'Bio');

select pg_temp.as_service();
create temp table ids as
  select public.encyclopedia_create('{"slug":"test-univ-a","name":"Test Universitet A","type_slug":"university","modules":["candidates","biographies","applications","articles","rankings","certificates","events","statistics"]}', 'a0000000-0000-4000-8000-000000000001') a,
         public.encyclopedia_create('{"slug":"test-univ-b","name":"Test Universitet B","type_slug":"university"}', 'a0000000-0000-4000-8000-000000000001') b;
grant select on ids to public;
select public.encyclopedia_set_status(a, 'active', null, 'a0000000-0000-4000-8000-000000000001'), public.encyclopedia_set_status(b, 'active', null, 'a0000000-0000-4000-8000-000000000001') from ids;
insert into public.encyclopedia_admins (encyclopedia_id, user_id, role_slug)
  select a, 'a0000000-0000-4000-8000-00000000000a'::uuid, 'owner' from ids union all select b, 'a0000000-0000-4000-8000-00000000000b', 'owner' from ids
  union all select a, 'a0000000-0000-4000-8000-0000000000aa', 'moderator' from ids;

-- ---------- TEST 3: bitta akkaunt, ikkita a'zolik ----------
select pg_temp.as_user('a0000000-0000-4000-8000-0000000000cc');
create temp table apps as select public.encyclopedia_apply(a, '{"consent":true,"faculty":"Huquq"}') app_a, public.encyclopedia_apply(b, '{"consent":true}') app_b from ids;
grant select on apps to public;
select pg_temp.denied('takroriy ariza rad etiladi', 'select public.encyclopedia_apply((select a from ids), ''{"consent":true}'')');
select pg_temp.denied('roziliksiz ariza rad etiladi', 'select public.encyclopedia_apply((select a from ids), ''{"consent":false}'')');
select pg_temp.denied('arizachi o‘z arizasini tasdiqlay olmaydi', 'select public.encyclopedia_review_application((select app_a from apps), ''approved'')');

select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select pg_temp.denied('A egasi B arizasini tasdiqlay olmaydi', 'select public.encyclopedia_review_application((select app_b from apps), ''approved'')');
select pg_temp.ok('A egasi o‘z arizasini tasdiqlaydi', (public.encyclopedia_review_application(app_a, 'approved', null, true) ->> 'created')::boolean) from apps;
-- TEST 7
select pg_temp.ok('takroriy tasdiqlash dublikat yaratmaydi', (public.encyclopedia_review_application(app_a, 'approved', null, true) ->> 'already')::boolean) from apps;
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000b');
select public.encyclopedia_review_application(app_b, 'approved', null, true) from apps;
select pg_temp.as_service();
select pg_temp.ok('bitta inson: 1 akkaunt', (select count(*) = 1 from public.candidates where user_id = 'a0000000-0000-4000-8000-0000000000cc'));
select pg_temp.ok('bitta inson: 2 tashkilot + 1 asosiy a’zolik', (select count(*) = 3 from public.encyclopedia_memberships where profile_id = 'a0000000-0000-4000-8000-0000000000cc'));
select pg_temp.ok('noyob a’zo 1, a’zolik 3', (s ->> 'unique_members')::int = (select count(distinct coalesce(m.profile_id, c.user_id, m.candidate_id)) from public.encyclopedia_memberships m left join public.candidates c on c.id = m.candidate_id where m.status = 'approved')
  and (s ->> 'memberships')::int >= (s ->> 'unique_members')::int + 2) from (select public.encyclopedia_platform_stats() s) x;

-- ---------- TEST 4: A admini B ga tega olmaydi ----------
-- Hujumchi ID larni bilib olgan eng yomon holat sinaladi.
create temp table b_ids as select m.id member, ad.id admin from public.encyclopedia_memberships m, public.encyclopedia_admins ad, ids
  where m.encyclopedia_id = ids.b and ad.encyclopedia_id = ids.b;
grant select on b_ids to public;
insert into public.encyclopedia_articles (encyclopedia_id, slug, title, status) select b, 'b-maqola', 'B maqolasi', 'draft' from ids;
insert into public.encyclopedia_private_details (encyclopedia_id, contact_name) select b, 'Maxfiy shaxs' from ids on conflict (encyclopedia_id) do update set contact_name = excluded.contact_name;
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select pg_temp.ok('A faqat o‘z ensiklopediyasini ko‘radi', (select array_agg(id) = array[(select a from ids)] from public.encyclopedias));
do $$
declare t text; n integer;
begin
  foreach t in array array['encyclopedia_private_details','encyclopedia_admins','encyclopedia_admin_invites','encyclopedia_modules','encyclopedia_branding','encyclopedia_branding_versions',
    'encyclopedia_domains','encyclopedia_files','encyclopedia_memberships','encyclopedia_applications','encyclopedia_articles','encyclopedia_events','encyclopedia_certificates',
    'encyclopedia_point_entries','encyclopedia_audit_logs'] loop
    execute format('select count(*) from public.%I where encyclopedia_id = (select b from ids)', t) into n;
    if n <> 0 then raise exception 'YIQILDI: A admini B.% dan % qator o‘qidi', t, n; end if;
    raise notice 'ok - A admini B.% ni o‘qiy olmaydi', t;
  end loop;
end $$;
select pg_temp.denied('A -> B a’zolar RPC', 'select * from public.encyclopedia_members_page((select b from ids))');
select pg_temp.denied('A -> B statistika RPC', 'select public.encyclopedia_stats((select b from ids))');
select pg_temp.denied('A -> B adminlar RPC', 'select * from public.encyclopedia_admins_list((select b from ids))');
select pg_temp.denied('A -> platforma statistikasi', 'select public.encyclopedia_platform_stats()');
select pg_temp.denied('A -> B brend qoralamasi', 'update public.encyclopedia_branding set draft = ''{"x":1}'' where encyclopedia_id = (select b from ids)');
select pg_temp.denied('A -> B brend nashri', 'select public.encyclopedia_publish_branding((select b from ids))');
select pg_temp.denied('A -> B modul', 'select public.encyclopedia_set_module((select b from ids), ''articles'', ''disabled'')');
select pg_temp.denied('A -> B maqola yaratish', 'insert into public.encyclopedia_articles (encyclopedia_id, slug, title) select b, ''hack'', ''Hack'' from ids');
select pg_temp.denied('A -> B maqola tahriri', 'update public.encyclopedia_articles set title = ''Hacked'' where slug = ''b-maqola''');
select pg_temp.denied('A -> B a’zolik holati', 'select public.encyclopedia_set_membership((select member from b_ids), ''suspended'', false)');
select pg_temp.denied('A -> B a’zosining ma’lumotini tahrirlash', 'update public.encyclopedia_memberships set faculty = ''x'' where id = (select member from b_ids)');
select pg_temp.denied('A -> B administratorini o‘chirish', 'select public.encyclopedia_update_admin((select admin from b_ids), ''analyst'', ''disabled'')');
select pg_temp.denied('A -> B a’zosiga ball', 'insert into public.encyclopedia_point_entries (encyclopedia_id, membership_id, points, reason, created_by) select a, (select member from b_ids), 10, ''hack'', auth.uid() from ids');
select pg_temp.denied('A -> B taklif', 'select public.encyclopedia_invite_admin((select b from ids), ''x@test.invalid'', ''analyst'', repeat(''a'',64), now() + interval ''1 day'')');
select pg_temp.denied('A -> B domen', 'insert into public.encyclopedia_domains (encyclopedia_id, hostname, kind, created_by) select b, ''evil.example.com'', ''custom'', ''a0000000-0000-4000-8000-00000000000a'' from ids');

-- ---------- Global bazaga chiqib ketmaydi ----------
select pg_temp.ok('is_admin() = false', not public.is_admin());
select pg_temp.ok('candidates jadvalidan faqat ommaviy qatorlar', not exists (select 1 from public.candidates where status <> 'published'));
do $$
declare t text; n integer;
begin
  foreach t in array array['applications','candidate_intakes','candidate_intake_links','audit_logs','vip_subscriptions','user_roles','point_ledger','bot_access'] loop
    begin execute format('select count(*) from public.%I', t) into n; exception when insufficient_privilege then n := 0; end;
    if n <> 0 then raise exception 'YIQILDI: tashkilot admini core %.dan % qator o‘qidi', t, n; end if;
    raise notice 'ok - core.% yopiq', t;
  end loop;
end $$;
select pg_temp.denied('global rol olish', 'insert into public.user_roles (user_id, role_id) select ''a0000000-0000-4000-8000-00000000000a'', id from public.roles where slug = ''super_admin''');
select pg_temp.denied('VIP berish', 'select public.vip_admin_grant(''a0000000-0000-4000-8000-0000000000cc'', ''vip'', now(), now() + interval ''1 year'', ''x'', ''a0000000-0000-4000-8000-00000000000a'')');
select pg_temp.denied('global profil tahriri', 'update public.candidates set full_name = ''Hacked'' where slug = ''test-talaba-bitta''');

-- ---------- Eskalatsiya ----------
select pg_temp.denied('holatni to‘g‘ridan-to‘g‘ri o‘zgartirish', 'update public.encyclopedias set status = ''archived'' where id = (select a from ids)');
select pg_temp.denied('holat RPC faqat platforma', 'select public.encyclopedia_set_status((select a from ids), ''archived'', ''x'', null)');
select pg_temp.denied('ballni to‘g‘ridan-to‘g‘ri yozish', 'update public.encyclopedia_memberships set points = 9999');
select pg_temp.denied('a’zolikni boshqa tenantga ko‘chirish', 'update public.encyclopedia_memberships set encyclopedia_id = (select b from ids)');
select pg_temp.denied('ega yangi ega tayinlay olmaydi', 'select public.encyclopedia_invite_admin((select a from ids), ''x@test.invalid'', ''owner'', repeat(''a'',64), now() + interval ''1 day'')');
select pg_temp.denied('admin jadvaliga to‘g‘ridan-to‘g‘ri yozish', 'insert into public.encyclopedia_admins (encyclopedia_id, user_id, role_slug) select b, ''a0000000-0000-4000-8000-00000000000a'', ''owner'' from ids');
select pg_temp.denied('domenni o‘zi faollashtirish', 'insert into public.encyclopedia_domains (encyclopedia_id, hostname, kind, status, created_by) select a, ''a.example.com'', ''custom'', ''active'', ''a0000000-0000-4000-8000-00000000000a'' from ids');
select pg_temp.denied('liderlar.uz subdomenini o‘zi olish', 'insert into public.encyclopedia_domains (encyclopedia_id, hostname, kind, created_by) select a, ''bank.liderlar.uz'', ''custom'', ''a0000000-0000-4000-8000-00000000000a'' from ids');
select pg_temp.denied('B a’zosiga A sertifikati', 'insert into public.encyclopedia_certificates (encyclopedia_id, membership_id, title, created_by) select a, (select member from b_ids), ''Soxta'', ''a0000000-0000-4000-8000-00000000000a'' from ids');
select pg_temp.as_user('a0000000-0000-4000-8000-0000000000aa');
select pg_temp.denied('moderator brend nashr qila olmaydi', 'select public.encyclopedia_publish_branding((select a from ids))');
select pg_temp.denied('moderator nashr bilan tasdiqlay olmaydi (members.publish yo‘q)', 'select public.encyclopedia_set_membership((select id from public.encyclopedia_memberships limit 1), ''approved'', true)');
select pg_temp.denied('moderator o‘z rolini oshira olmaydi', 'select public.encyclopedia_update_admin((select id from public.encyclopedia_admins where user_id = auth.uid()), ''owner'', ''active'')');
select pg_temp.denied('moderator maqola yoza olmaydi', 'insert into public.encyclopedia_articles (encyclopedia_id, slug, title) select a, ''mod'', ''Mod'' from ids');

-- ---------- Taklif: faqat aynan o'sha email ----------
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select public.encyclopedia_invite_admin(a, 'owner-b@test.invalid', 'editor', repeat('b', 64), now() + interval '1 day') from ids;
select pg_temp.as_user('a0000000-0000-4000-8000-0000000000cc');
select pg_temp.denied('begona taklifni qabul qila olmaydi', 'select public.encyclopedia_accept_invite(repeat(''b'',64))');
select pg_temp.as_service();
update public.encyclopedia_admin_invites set expires_at = now() - interval '1 minute' where token_hash = repeat('b', 64);
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000b');
select pg_temp.denied('muddati o‘tgan taklif', 'select public.encyclopedia_accept_invite(repeat(''b'',64))');

-- ---------- TEST 8: modul ----------
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
insert into public.encyclopedia_articles (encyclopedia_id, slug, title, status) select a, 'a-maqola', 'A maqolasi', 'published' from ids;
select pg_temp.denied('IFM yoqilmaydi', 'select public.encyclopedia_set_module((select a from ids), ''ifm'', ''enabled'')');
select pg_temp.denied('qurilmagan modul yoqilmaydi', 'select public.encyclopedia_set_module((select a from ids), ''podcasts'', ''enabled'')');
select pg_temp.as_anon();
select pg_temp.ok('modul yoqiq — maqola ko‘rinadi', (select count(*) = 1 from ids, public.encyclopedia_public_articles(a)));
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select public.encyclopedia_set_module(a, 'articles', 'disabled') from ids;
select pg_temp.denied('modul o‘chiq — yozish yopiq', 'insert into public.encyclopedia_articles (encyclopedia_id, slug, title) select a, ''yana'', ''Yana bir'' from ids');
select pg_temp.as_anon();
select pg_temp.ok('modul o‘chiq — ro‘yxat bo‘sh', (select count(*) = 0 from ids, public.encyclopedia_public_articles(a)));
select pg_temp.ok('modul o‘chiq — sahifa yo‘q', (select public.encyclopedia_public_article(a, 'a-maqola') is null from ids));

-- ---------- TEST 5, 9: brend va domen ----------
select pg_temp.as_service();
create temp table before_b as select published, published_version from public.encyclopedia_branding where encyclopedia_id = (select b from ids);
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
update public.encyclopedia_branding set draft = '{"style":"luxury"}' where encyclopedia_id = (select a from ids);
select public.encyclopedia_publish_branding(a) from ids;
select pg_temp.as_service();
select pg_temp.ok('A brendi B ni o‘zgartirmaydi', (select x.published is not distinct from y.published and x.published_version = y.published_version from public.encyclopedia_branding x, before_b y where x.encyclopedia_id = (select b from ids)));
insert into public.encyclopedia_domains (encyclopedia_id, hostname, kind) select a, 'yoshlar.example.org', 'custom' from ids;
select pg_temp.as_anon();
select pg_temp.ok('tasdiqlanmagan domen tenantni ochmaydi', public.encyclopedia_public_config(null, 'yoshlar.example.org') is null);
select pg_temp.as_service();
select pg_temp.denied('DNS tasdig‘isiz faollashmaydi', 'update public.encyclopedia_domains set status = ''active'' where hostname = ''yoshlar.example.org''');
update public.encyclopedia_domains set status = 'active', dns_verified_at = now(), is_primary = true where hostname = 'yoshlar.example.org';
select pg_temp.denied('faol domenni boshqa tenant ola olmaydi', 'insert into public.encyclopedia_domains (encyclopedia_id, hostname, kind, status, dns_verified_at) select b, ''yoshlar.example.org'', ''custom'', ''active'', now() from ids');
select pg_temp.as_anon();
select pg_temp.ok('tasdiqlangan domen to‘g‘ri tenantni ochadi', (public.encyclopedia_public_config(null, 'yoshlar.example.org') ->> 'slug') = 'test-univ-a');
select pg_temp.ok('ommaviy konfiguratsiyada mas’ul shaxs yo‘q', public.encyclopedia_public_config(null, 'yoshlar.example.org')::text !~* 'contact|maxfiy');
select pg_temp.ok('ommaviy a’zo sahifasida telefon yo‘q', (select public.encyclopedia_public_member(a, 'test-talaba-bitta')::text !~ '901112233' from ids));
select pg_temp.denied('anon tenant jadvalini o‘qiy olmaydi', 'select * from public.encyclopedia_memberships');
select pg_temp.denied('anon preview ololmaydi', 'select 1 from (select public.encyclopedia_public_config(''test-univ-a'', null, true) c) x where (c ->> ''preview'')::boolean');

-- ---------- Tashkilot anketasi asosiy quvurdan tashqarida ----------
select pg_temp.as_service();
insert into public.candidate_intakes (id, intake_method, full_name, encyclopedia_id, status) select 'd0000000-0000-4000-8000-000000000001', 'secure_link', 'Yangi Nomzod Test', a, 'draft' from ids;
update public.candidate_intakes set submitted_at = now(), status = 'submitted' where id = 'd0000000-0000-4000-8000-000000000001';
select pg_temp.ok('nashr quvuri navbatiga tushmaydi', (select post_pipeline_status is null from public.candidate_intakes where id = 'd0000000-0000-4000-8000-000000000001'));
select pg_temp.ok('tahririyat CRM ro‘yxatida yo‘q', not exists (select 1 from public.candidate_intake_crm where id = 'd0000000-0000-4000-8000-000000000001'));
select pg_temp.denied('to‘lov quvuriga qo‘shib bo‘lmaydi', 'update public.candidate_intakes set payment_status = ''paid'' where id = ''d0000000-0000-4000-8000-000000000001''');
select pg_temp.denied('anketani boshqa tenantga ko‘chirib bo‘lmaydi', 'update public.candidate_intakes set encyclopedia_id = (select b from ids) where id = ''d0000000-0000-4000-8000-000000000001''');
update public.candidate_intakes set status = 'approved' where id = 'd0000000-0000-4000-8000-000000000001';
select public.promote_candidate_intake('d0000000-0000-4000-8000-000000000001', null, false, null, 'yangi-nomzod-test');
select pg_temp.ok('yangi profil o‘z tenantini biladi', (select origin_encyclopedia_id = (select a from ids) and status = 'draft' from public.candidates where slug = 'yangi-nomzod-test'));
select pg_temp.denied('Liderlar.uz da avtomatik nashr etilmaydi', 'update public.candidates set status = ''published'' where slug = ''yangi-nomzod-test''');

-- ---------- Panel eshigi ----------
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select pg_temp.ok('panel o‘z tashkilotida ochiladi', (public.encyclopedia_my_access('test-univ-a') -> 'permissions') ? 'members.manage');
select pg_temp.ok('panel boshqa tashkilotda ochilmaydi', public.encyclopedia_my_access('test-univ-b') is null);
select pg_temp.ok('asosiy tenant paneli tashkilot adminiga yo‘q', public.encyclopedia_my_access('liderlar') is null);
select pg_temp.as_anon();
select pg_temp.denied('anon panel ruxsatini so‘ray olmaydi', 'select public.encyclopedia_my_access(''test-univ-a'')');

-- ---------- Anketa yuborilishi arizani shu tranzaksiyada yangilaydi ----------
select pg_temp.as_service();
insert into public.candidate_intakes (id, intake_method, full_name, encyclopedia_id, status) select 'd0000000-0000-4000-8000-000000000002', 'secure_link', 'Ikkinchi Nomzod', a, 'draft' from ids;
insert into public.encyclopedia_applications (encyclopedia_id, source, status, intake_id, full_name) select a, 'panel_link', 'link_sent', 'd0000000-0000-4000-8000-000000000002', 'Ikkinchi Nomzod' from ids;
update public.candidate_intakes set status = 'submitted', submitted_at = now(), consent_given = true, consent_at = now(), phone_e164 = '+998901110000' where id = 'd0000000-0000-4000-8000-000000000002';
select pg_temp.ok('ariza avtomatik "yangi" bo‘ladi', (select status = 'submitted' and consent_at is not null and contact_phone = '+998901110000' from public.encyclopedia_applications where intake_id = 'd0000000-0000-4000-8000-000000000002'));

-- ---------- Telegram: ulash kaliti va tashkilot doirasi ----------
insert into public.encyclopedia_telegram_links (token_hash, admin_id, expires_at)
  select repeat('a', 64), id, now() + interval '10 minutes' from public.encyclopedia_admins where user_id = 'a0000000-0000-4000-8000-00000000000a'
  union all select repeat('b', 64), id, now() - interval '1 minute' from public.encyclopedia_admins where user_id = 'a0000000-0000-4000-8000-00000000000b';
select pg_temp.ok('ulash kaliti ishlaydi', (public.encyclopedia_link_telegram(repeat('a', 64), 555000111, 'a_owner') ->> 'ok')::boolean);
select pg_temp.ok('ulash kaliti bir martalik', not (public.encyclopedia_link_telegram(repeat('a', 64), 555000222, 'hujumchi') ->> 'ok')::boolean);
select pg_temp.ok('muddati o‘tgan kalit ishlamaydi', not (public.encyclopedia_link_telegram(repeat('b', 64), 555000222, 'hujumchi') ->> 'ok')::boolean);
select pg_temp.ok('noma’lum kalit ishlamaydi', not (public.encyclopedia_link_telegram(repeat('c', 64), 555000222, 'hujumchi') ->> 'ok')::boolean);
select pg_temp.ok('bot faqat o‘z tashkilotini ko‘radi', (select array_agg(encyclopedia_id) = array[(select a from ids)] from public.encyclopedia_telegram_scopes(555000111, 'applications.link')));
select pg_temp.ok('begona Telegram ID hech narsa ko‘rmaydi', not exists (select 1 from public.encyclopedia_telegram_scopes(555000222, 'applications.link')));
select public.encyclopedia_set_module(a, 'applications', 'disabled', 'a0000000-0000-4000-8000-000000000001') from ids;
select pg_temp.ok('arizalar moduli o‘chsa bot havola bermaydi', not exists (select 1 from public.encyclopedia_telegram_scopes(555000111, 'applications.link')));
select public.encyclopedia_set_module(a, 'applications', 'enabled', 'a0000000-0000-4000-8000-000000000001') from ids;
update public.profiles set is_active = false where id = 'a0000000-0000-4000-8000-00000000000a';
select pg_temp.ok('bloklangan akkaunt botda ham bloklangan', not exists (select 1 from public.encyclopedia_telegram_scopes(555000111, 'applications.link')));
update public.profiles set is_active = true where id = 'a0000000-0000-4000-8000-00000000000a';
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select pg_temp.denied('sessiya bilan Telegram doirasi so‘ralmaydi', 'select * from public.encyclopedia_telegram_scopes(555000111, ''applications.link'')');
select pg_temp.denied('sessiya bilan Telegram ulab bo‘lmaydi', 'select public.encyclopedia_link_telegram(repeat(''a'', 64), 1, null)');
select pg_temp.as_service();

-- ---------- To'xtatish va arxiv ma'lumotni o'chirmaydi ----------
select public.encyclopedia_set_status(a, 'suspended', 'sinov', 'a0000000-0000-4000-8000-000000000001') from ids;
select pg_temp.as_anon();
select pg_temp.ok('to‘xtatilgan sayt yopiq', public.encyclopedia_public_config('test-univ-a') is null);
select pg_temp.as_user('a0000000-0000-4000-8000-00000000000a');
select pg_temp.ok('to‘xtatilganda ko‘rish mumkin', (select count(*) > 0 from public.encyclopedia_memberships));
select pg_temp.ok('to‘xtatilganda panel faqat ko‘rish rejimida', not exists (select 1 from jsonb_array_elements_text(public.encyclopedia_my_access('test-univ-a') -> 'permissions') p where p not like '%.view'));
select pg_temp.denied('to‘xtatilganda yozish yopiq', 'update public.encyclopedia_memberships set faculty = ''x''');
select pg_temp.as_service();
select pg_temp.ok('ma’lumot joyida', (select count(*) = 1 from public.encyclopedia_memberships where encyclopedia_id = (select a from ids)));
select pg_temp.denied('audit jurnali o‘zgarmaydi', 'update public.encyclopedia_audit_logs set action = ''soxta''');

-- ---------- Backfill idempotent ----------
select pg_temp.ok('backfill dry-run hech narsa yozmaydi', (public.encyclopedia_backfill_primary(true) ->> 'inserted')::int = 0);
select public.encyclopedia_backfill_primary(false);
select pg_temp.ok('ikkinchi backfill 0 qator', (public.encyclopedia_backfill_primary(false) ->> 'inserted')::int = 0);

rollback;
