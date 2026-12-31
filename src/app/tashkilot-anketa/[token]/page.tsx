import type { Metadata } from "next";
import { OnboardingForm } from "@/components/encyclopedia/onboarding-form";
import { PublicFrame } from "@/components/encyclopedia/public-frame";
import { limitPublic, resolveOnboarding } from "@/lib/encyclopedia/public-links";
import type { TokenPage } from "@/lib/encyclopedia/page-types";
import { activeTypes, readyModules } from "@/lib/encyclopedia/platform-data";

export const metadata: Metadata = { title: "Tashkilot anketasi", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({ params }: TokenPage) {
  const { token } = await params;
  try { await limitPublic("onboarding-page", 60); } catch { return <PublicFrame title="Juda ko‘p urinish" text="Bir daqiqadan keyin sahifani yangilang." />; }
  const link = await resolveOnboarding(token);
  if (!link) return <PublicFrame title="Havola ishlamaydi" text="Havolaning muddati tugagan, u bekor qilingan yoki to‘liq nusxalanmagan. Havolani yuborgan odamdan yangisini so‘rang." />;
  if (link.status === "submitted") return <PublicFrame title="Anketa tekshirilmoqda" text="Ma’lumotlaringiz qabul qilingan. Qo‘shimcha savol bo‘lsa, izoh shu sahifada chiqadi." />;
  if (link.status === "approved") return <PublicFrame title="Anketa tasdiqlangan" text="Ensiklopediyangiz yaratildi. Panelga kirish uchun administrator taklifini alohida havola orqali olasiz." />;
  const [types, modules] = await Promise.all([activeTypes(), readyModules()]);
  return (
    <PublicFrame wide title="Tashkilotingiz ensiklopediyasi" text="Anketani to‘ldiring, Liderlar.uz jamoasi tekshirib, saytingizni tayyorlaydi. Bir o‘tirishda tugatish shart emas: yozganlaringiz saqlanib boradi.">
      {link.status === "needs_info" && link.review_note ? <div role="alert" className="mb-5 rounded-[18px] border border-amber/50 bg-amber/12 p-5 text-ink"><p className="font-bold">Qo‘shimcha ma’lumot kerak</p><p className="mt-1 whitespace-pre-line leading-relaxed">{link.review_note}</p></div> : null}
      <OnboardingForm token={token} draft={link.payload} files={link.files} types={types} modules={modules} />
    </PublicFrame>
  );
}
