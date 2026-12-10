# Liderlar Online: DOCX + tashqi AI orqali 4 bosqichli import

Yuborilgan, Nashrda va Qoralamada ro‘yxatlarining yuqori o‘ngida `articles.create`
ruxsati bor foydalanuvchilarga “Yangi maqola qo‘shish” tugmasi ko‘rinadi.
Mavjud nomzod sahifasidagi yaratish/tahrirlash yo‘li o‘zgarishsiz qoladi.

1. Prompt: DOCX tashqi AI chatga qo‘lda biriktiriladi. AI bitta JSON va alohida
   1600×900 banner beradi. Dastur AI API’ga avtomatik so‘rov yubormaydi.
2. JSON + banner: faqat `author_name`, `title`, `summary`, `content_markdown`.
   Annotatsiya ko‘rsatish kaliti bor. Rasm 8 MB gacha; 16:9 bo‘lmasa markazidan
   qirqish tugmasi bor. Qirqilgan bannerdagi sarlavhani admin tekshiradi.
3. Muallif: nashr etilgan nomzodlar orasida lotin/kirill va yozuv farqlarini
   hisobga olib qidiriladi. Hatto aniq moslik ham qo‘lda tanlanadi.
4. Preview: mavjud `parseRichText` qoidalari, to‘liq matn, banner, muallif va
   ko‘rinadigan annotatsiya. Asl DOCX bilan solishtirib tekshirish tasdig‘i kerak.

## Matn

JSON parser asosiy matnga trim, spacing o‘zgartirish, imlo tuzatish yoki boshqa
transformatsiya qo‘llamaydi. Bazadagi `content` JSON’dan kelgan matnning aynan
nusxasi. Harfma-harf saqlanish testi CRLF, ikki bo‘shliq, tinish belgilari,
o‘zbek/kirill, she’r bandlari va oxirgi manbani tekshiradi.

Prompt Kirishdan Foydalanilgan adabiyotlarning oxirigacha aynan olishni,
kalit so‘zlar va oldingi xizmat ma’lumotlarini body’ga kiritmaslikni talab qiladi.
Bu chegaralari yo‘q asarga ular sun’iy qo‘shilmaydi. Aslda annotatsiya bo‘lmasa
AI alohida annotatsiya yozadi. Body’ga qo‘shilmaydi. Manba annotatsiyasi 400
belgidan uzun bo‘lsa AI jim qisqartirish o‘rniga aniqlashtirish so‘rashi aytilgan.

Dastur DOCX’ni o‘zi o‘qimaydi va AI ko‘chirgan matnni DOCX bilan avtomatik
solishtirmaydi. Shuning uchun yakuniy manba tekshiruvi admin zimmasida.
HTML bajarilmaydi; preview va saqlangan matn bir xil rich-text parseriga tayanadi.

## Annotatsiya

Kalit yoqilsa `subtitle` (maqola tepasida) va `excerpt` (kartochkalarda) annotatsiya
bilan saqlanadi. O‘chirilsa ikkalasi null. Asl annotatsiya va matn 1-reviziyada
saqlanadi; ular nashrning asosiy matniga aralashtirilmaydi.

## Saqlash va nashr

- Yangi DB jadvali/ustuni yoki migration kerak emas.
- Banner faqat oxirgi Nashr qilish bosilganda mavjud signed upload oqimidan o‘tadi.
- Server Storage manzilini, media egasini, nomzodini va sharp orqali haqiqiy
  rasm turini/o‘lchamini tekshiradi. Client bergan o‘lchamga ishonmaydi.
- Nashr alohida `articles.create`, `articles.edit`, `articles.submit`,
  `articles.publish`, `media.upload`, `candidates.view` bilan tekshiriladi.
- Mavjud `applyEditorialAction` orqali avval tasdiqlash, keyin nashr, audit va
  nashr kanallari bajariladi. Mavjud reyting/AdabiyotX ishlashi o‘zgartirilmaydi.
- Bir qoralamaga bitta UUID beriladi. Retry aynan shu yozuvni davom ettiradi;
  mavjud yozuv boshqa mazmunda yoki boshqa adminniki bo‘lsa yozib yubormaydi.
- Oyna yopilsa React holati va tanlangan banner qoladi. JSON, annotatsiya va UUID
  sessionStorage’da ham saqlanadi. Sahifa yangilangach banner qayta tanlanadi.
- Sessiya xotirasi o‘chiq bo‘lsa qoralama faqat oyna xotirasida saqlanadi.

Local ilova `.env.local`dagi Supabase loyihasiga ulangan. Undagi Nashr qilish
ham shu bazaga yozadi; UI sinovi uchun oxirgi tasdiqni bosish shart emas.

## Tekshiruv

`node --test tests/online-article-import.test.ts`

Testlar JSON, matn o‘zgarmasligi, prompt chegaralari, 16:9, muallif mosligi,
xavfsiz render ma’lumotlari va qayta urinilgandagi tahririyat ketma-ketligini
tekshiradi. Haqiqiy bazada nashr qilish avtomatik testda bajarilmaydi.

## Mavjud maqolani tahrirlash

`/online-maqolalar/[id]/edit` mavjud maqola bilan to‘ldirilgan uchta erkin tanlanadigan bo‘limni ochadi: Ko‘rish va tahrirlash, Muallif, JSON bilan to‘liq tahrirlash. Avval preview ochiladi. Rasm ustiga bosilganda banner tahriri shu joyda ochiladi. Saqlash tugmasi aylanmaydigan pastki panelda doim ko‘rinadi. Preview’da sarlavha, qisqa tavsif yoki matn bo‘lagi ustiga bosib tahrirlash mumkin. Blok tahriri faqat shu manba oralig‘ini almashtiradi; boshqa matn, bo‘shliqlar va qator ajratkichlari saqlanadi. Alohida kichik sarlavhali eski maqolalar ham qo‘llanadi.

“O‘zgarishlarni tatbiq etish” yangi maqola yaratmaydi va nashr holati, slug yoki nashr vaqtini almashtirmaydi. Saqlash `articles.edit` ruxsatini va maqolaning ochilgan versiyasini tekshiradi; parallel tahrir ustidan yozilmaydi. Yangi banner yuklansa, haqiqiy rasm turi/o‘lchami, media egasi va 16:9 nisbati tekshiriladi. Eski banner o‘z holicha saqlanishi mumkin. Muallif almashtirilsa, yangi profil tekshiriladi. Tahrirlash oynasi yopilganda `/online-maqolalar/nashrda` ro‘yxatiga qaytiladi; saqlanmagan tahrirlar bekor bo‘ladi. Yangi maqola nashr qilingach havolani nusxalash oynasi qoladi va “Yopish” shu ro‘yxatga olib boradi.

Tekshiruvlar: `tests/online-article-edit.test.ts`, import va rich-text testlari. Avtomatik testlar haqiqiy bazada maqola o‘zgartirmaydi.
