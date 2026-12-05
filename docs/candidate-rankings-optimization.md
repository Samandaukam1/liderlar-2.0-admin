# Nomzodlar Reytingi: bazada sahifalash

`20261205110000_candidate_rankings_pagination.sql` migrationi faqat nashr etilgan,
o‘chirilmagan nomzodlarni o‘qiydigan service-role RPC va ikki kichik indeks yaratadi.
Mavjud ball formulasi, nomzodlar yoki boshqa bo‘limlar o‘zgartirilmaydi.

## Ishlash tartibi

- Sahifa `get_candidate_rankings` RPC orqali 20 ta yozuv, filtrlangan jami son,
  0 ballilar soni, o‘rtacha ball va haqiqiy sahifa raqamini oladi.
- Barcha filtr va saralash bazada ishlaydi. Bir xil ball: sana tartibi, keyin ID.
- Lotin/kirill, apostrof va ism yozilishi bo‘yicha qidiruv oldingi `nameSkeleton`
  qoidalari bilan moslashtirilgan; SQL/TypeScript mosligi testda tekshiriladi.
- Hali hisoblanmagan nomzod: 0 ball, reyting o‘rni null.
- CSV bir xil RPC orqali 500 tadan oqim bilan uzatiladi. Har bo‘lakda statistika
  qayta hisoblanmaydi va butun eksport ilova xotirasida yig‘ilmaydi.
- Bu sahifadagi profil va pagination havolalari oldindan yuklanmaydi (prefetch=false).
- Har HTTP so‘rovda avvalgi ruxsat tekshiruvlari saqlanadi. RPC’ni `anon` yoki
  `authenticated` bevosita chaqira olmaydi.

SQL statistikasi barcha mos yozuvlarni bazaning ichida ko‘rib chiqadi; optimallashtirish
ularni har sahifada ilovaga tashish va ilova xotirasida saralashni yo‘qotadi.
CSV vaqtida baza o‘zgarsa, sahifalar alohida snapshotlardan o‘qilishi mumkin;
eksport uzun davom etsa, reytingni qayta hisoblashni u tugagach bajarish ma’qul.

## Qo‘llash va tekshirish

Supabase SQL Editor’da migration faylini to‘liq bajaring. Avval migration,
keyin yangi ilova kodini joylang. Tranzaksiya va 5 soniyalik lock timeout bor:
qulfni kutish uzaysa migration bekor bo‘ladi, mavjud ilova o‘zgarishsiz qoladi.

2026-12-05 kuni LIDERLAR.UZ bazasiga qo‘llandi. O‘sha paytdagi o‘lchov:

- Nomzodlar indeksi: 304 kB; reyting indeksi: 408 kB; jami 712 kB.
- `max=20`: 5603 ta mos nomzod; 20 ta yozuv qaytdi; SQL bajarilishi 72.72 ms.
- Tarmoq orqali sinov RPC’lari: odatiy filtrlar 0.4–1.5 s, ism qidiruvi 2.7 s.
  Bular sahifaning to‘liq yuklanish vaqti emas va kelajak tezligi kafolati emas.

Indekslar hajmini va RPC natijasini `supabase/tests/candidate_rankings_readonly.sql`
bilan qayta tekshirish mumkin. So‘rovlar faqat o‘qiydi.

## Testlar

```sh
node --test tests/candidate-rankings.test.ts tests/candidate-rankings-query.test.ts
```

Haqiqiy PostgreSQL mexanizmida 1203 ta namunaviy yozuv bilan regressiya testi
PGlite’da bajariladi. Bu faqat test muhiti, production dependency emas:

```sh
npm install --prefix /tmp/liderlar-sql-test --no-audit --no-fund @electric-sql/pglite
PGLITE_MODULE=/tmp/liderlar-sql-test/node_modules/@electric-sql/pglite/dist/index.js node --test tests/candidate-rankings-sql.test.ts
```

## Orqaga qaytarish

Faqat indekslarni olib tashlash ma’lumotlarni o‘chirmaydi, RPC ishlashda davom etadi:

```sql
drop index if exists public.idx_candidate_rankings_published_region_date;
drop index if exists public.idx_candidate_rankings_current_overall;
```

RPC’larni ham olib tashlashdan oldin ilova kodini avvalgi yuklovchiga qaytarish kerak.
Quyidagi amallarni faqat shu shart bajarilgandan keyin qo‘llang:

```sql
drop function if exists public.get_candidate_rankings(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz,text,text,integer,integer,boolean);
drop function if exists public.candidate_rankings_filtered(text,text[],text,numeric,numeric,boolean,timestamptz,timestamptz);
drop function if exists public.candidate_ranking_name_key(text);
notify pgrst, 'reload schema';
```

## TXT eksport

“Ro‘yxatni ko‘rish” tugmasi `/api/export/candidate-rankings-txt` orqali UTF-8 matnni olib, arizalardagi kabi modal oynada ko‘rsatadi. Fayl avtomatik yuklanmaydi. “Nusxalash” tugmasi barcha filtrlangan natijalarni clipboard’ga oladi.
Har qator: `1. Ism-familiya -- @username -- ball`. Raqamlar 500 talik bo‘laklar orasida uzluksiz davom etadi. Username topilmasa `-` yoziladi.
Filtrlangan barcha natijalar va saralash saqlanadi. Ma’lumot 500 tadan oqim bilan
uzatiladi; PDF, shriftlar va sahifa maketi hisoblanmaydi.

`20261205130000_candidate_ranking_contacts.sql` kontakt RPC’si bitta bo‘lakdagi
500 tagacha nomzod uchun Telegram username’larni birgalikda oladi. Har nomzodga
alohida so‘rov yuborilmaydi. Avval faol Telegram bog‘lanishi, keyin manba anketasi,
keyin eng so‘nggi bog‘langan anketa ishlatiladi. Ruxsatlar serverda tekshiriladi.

Tayyorlash davomida spinner ko‘rinadi. Barcha bo‘laklar kelmaguncha nusxalash ochilmaydi. Oynani yopish so‘rovni bekor qiladi, xatolikda qayta urinish mumkin. Filtrlar o‘zgarsa eski oyna yopiladi. Nusxalash nomzod yoki ariza holatini o‘zgartirmaydi.
