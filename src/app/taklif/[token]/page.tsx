import type { Metadata } from "next";
import Link from "next/link";
import { AcceptInvite, RegisterInvite } from "@/components/encyclopedia/invite-form";
import { PublicFrame } from "@/components/encyclopedia/public-frame";
import { Card } from "@/components/ui/primitives";
import { signOutAction } from "@/lib/actions/auth";
import { getPanelUser } from "@/lib/encyclopedia/context";
import type { TokenPage } from "@/lib/encyclopedia/page-types";
import { limitPublic, resolveInvite } from "@/lib/encyclopedia/public-links";

export const metadata: Metadata = { title: "Administrator taklifi", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: TokenPage) {
  const { token } = await params;
  try { await limitPublic("invite-page", 30); } catch { return <PublicFrame title="Juda ko‘p urinish" text="Bir daqiqadan keyin sahifani yangilang." />; }
  const invite = await resolveInvite(token);
  if (!invite) return <PublicFrame title="Taklif ishlamaydi" text="Taklif muddati tugagan yoki bekor qilingan. Tashkilot egasidan yangi havola so‘rang." />;
  if (invite.accepted) return <PublicFrame title="Taklif qabul qilingan" text="Bu havola bir marta ishlaydi."><Link href="/tashkilot" className="font-bold text-brand hover:underline">Tashkilot paneliga o‘tish</Link></PublicFrame>;
  const { user } = await getPanelUser();
  const matches = user?.email?.toLowerCase() === invite.email;
  const login = `/login?next=${encodeURIComponent(`/taklif/${token}`)}`;
  return (
    <PublicFrame title={invite.organization} text={<>Sizni <b className="text-ink">{invite.role.toLowerCase()}</b> sifatida taklif qilishdi. Taklif <b className="break-all text-ink">{invite.email}</b> uchun.</>}>
      <Card className="p-6">
        {matches ? <AcceptInvite token={token} /> : user ? (
          <><p className="mb-4 text-sm leading-relaxed text-ink-soft">Siz hozir <b className="break-all text-ink">{user.email}</b> bilan kirgansiz. Taklifni qabul qilish uchun yuqoridagi email bilan kiring.</p><form action={signOutAction}><button type="submit" className="text-sm font-bold text-brand hover:underline">Boshqa akkauntga o‘tish</button></form></>
        ) : (
          <>
            {invite.selfRegister ? <RegisterInvite token={token} email={invite.email} /> : <p className="text-sm leading-relaxed text-ink-soft">Avval shu email bilan Liderlar akkauntiga kiring. Akkaunt bo‘lmasa, <a href="https://liderlar.uz/royxatdan-otish" className="font-bold text-brand hover:underline">liderlar.uz saytida ro‘yxatdan o‘ting</a> va shu havolani qayta oching.</p>}
            <p className="mt-5 border-t border-line pt-4 text-sm text-ink-soft">Akkauntingiz bormi? <Link href={login} className="font-bold text-brand hover:underline">Kirish</Link></p>
          </>
        )}
      </Card>
    </PublicFrame>
  );
}
