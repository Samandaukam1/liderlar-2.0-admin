import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Building2 } from "lucide-react";
import { Badge } from "@/components/admin/badges";
import { signOutAction } from "@/lib/actions/auth";
import { getAdminContext } from "@/lib/auth";
import { ENCYCLOPEDIA_STATUS } from "@/lib/encyclopedia/config";
import { getPanelUser, listMyPanels } from "@/lib/encyclopedia/context";

export const metadata = { title: "Tashkilot paneli" };
export const dynamic = "force-dynamic";

export default async function OrganizationIndexPage() {
  const { user } = await getPanelUser();
  if (!user) redirect("/login?next=/tashkilot");
  const [panels, admin] = await Promise.all([listMyPanels(), getAdminContext()]);
  const open = panels.filter((p) => p.status !== "archived");
  if (open.length === 1) redirect(`/tashkilot/${open[0].slug}`);
  if (!open.length && admin?.permissions.has("encyclopedias.view")) redirect("/ensiklopediyalar/nazorat");

  return (
    <main className="flex min-h-screen items-center justify-center bg-navy-deep p-4">
      <div className="w-full max-w-[520px] rounded-panel bg-white p-7 text-[#0b1f33] shadow-pop">
        <h1 className="text-2xl font-bold">{open.length ? "Qaysi tashkilot?" : "Panelga ruxsat yo‘q"}</h1>
        {open.length ? (
          <ul className="mt-5 space-y-2.5">
            {open.map((p) => (
              <li key={p.slug}><Link href={`/tashkilot/${p.slug}`} className="group flex items-center gap-4 rounded-[18px] border border-[#d9e2ec] p-4 transition hover:border-[#1677ff]">
                <span className="rounded-xl bg-[#eaf2ff] p-2.5 text-[#1677ff]"><Building2 className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block font-bold leading-tight">{p.name}</span><span className="text-sm text-[#52657a]">{p.role}</span></span>
                {p.status !== "active" ? <Badge accent={ENCYCLOPEDIA_STATUS[p.status].accent}>{ENCYCLOPEDIA_STATUS[p.status].label}</Badge> : null}
                <ArrowRight className="h-4 w-4 text-[#52657a] transition group-hover:translate-x-1" />
              </Link></li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-[#52657a]"><b className="break-all text-[#0b1f33]">{user.email}</b> akkaunti birorta tashkilotga biriktirilmagan. Tashkilot egasidan taklif havolasini so‘rang yoki boshqa akkaunt bilan kiring.</p>
        )}
        <form action={signOutAction} className="mt-6"><button type="submit" className="text-sm font-bold text-[#1677ff] hover:underline">Boshqa akkaunt bilan kirish</button></form>
      </div>
    </main>
  );
}
