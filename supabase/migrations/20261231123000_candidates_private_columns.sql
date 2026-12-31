-- ============================================================
-- Nomzod jadvalida ustun darajasidagi huquqlar
--
-- Ommaviy sayt va oddiy sessiya faqat o'zi ishlatadigan ustunlarni o'qiydi;
-- aloqa ma'lumoti va anketaning xom matni faqat server kalitida qoladi.
-- Qatorlar, siyosatlar va service_role (ikkala ilova serveri) o'zgarmaydi,
-- ma'lumot o'zgarmaydi. Ortga qaytarish — bitta GRANT.
--
-- DIQQAT: `candidates` ga yangi OMMAVIY ustun qo'shilsa, unga alohida
--   grant select (ustun) on public.candidates to anon, authenticated;
-- kerak bo'ladi. Aks holda ustun yopiq qoladi — bu ataylab shunday.
-- ============================================================

set local lock_timeout = '8s';

do $$
declare
  v_private constant text[] := array['phone', 'email', 'telegram_username', 'raw_content', 'unparsed_content', 'ai_raw_response'];
  v_public text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_public
  from pg_attribute a
  where a.attrelid = 'public.candidates'::regclass and a.attnum > 0 and not a.attisdropped and a.attname <> all (v_private);
  revoke select on public.candidates from anon, authenticated;
  execute format('grant select (%s) on public.candidates to anon, authenticated', v_public);
end;
$$;
