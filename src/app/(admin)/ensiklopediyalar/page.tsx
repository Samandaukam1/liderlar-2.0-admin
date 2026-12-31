import Link from "next/link";
import { BookOpenCheck, Building2, ClipboardList, Inbox, Landmark, ShieldCheck, UserCheck, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { ChartCard, StatCard } from "@/components/admin/cards";
import { CategoryBarChart, ViewsAreaChart } from "@/components/admin/charts";
import { ErrorState } from "@/components/ui/feedback";
import { countryName } from "@/lib/encyclopedia/config";
import { formatNumber } from "@/lib/utils";

export const metadata = { title: "Ensiklopediyalar" };
export const dynamic = "force-dynamic";

interface PlatformStats {
  encyclopedias: number; by_status: Record<string, number>; unique_members: number; memberships: number; org_memberships: number; published_profiles: number;
  open_applications: number; applications_7d: number; active_admins: number; pending_requests: number;
  by_type: { label: string; value: number }[]; by_country: { label: string; value: number }[];
  top_organizations: { id: string; label: string; slug: string; value: number }[]; growth: { label: string; memberships: number; encyclopedias: number }[];
}
const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const month = (label: string) => `${MONTHS[Number(label.slice(5)) - 1]} ${label.slice(2, 4)}`;

export default async function EncyclopediasDashboard() {
  await requirePermission("encyclopedias.view");
  const { data, error } = await (await createSupabaseServerClient()).rpc("encyclopedia_platform_stats");
  if (error || !data) return <><PageHeader title="Ensiklopediyalar" /><ErrorState title="Ko‘rsatkichlar olinmadi" description={error?.message} /></>;
  const s = data as unknown as PlatformStats;
  const organizations = s.encyclopedias - 1;

  return (
    <>
      <PageHeader title="Ensiklopediyalar" description="Barcha tashkilotlar bo‘yicha haqiqiy ko‘rsatkichlar. Liderlar.uz — asosiy ensiklopediya, umumiy songa kiradi." />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Jami ensiklopediyalar" value={s.encyclopedias} icon={Landmark} href="/ensiklopediyalar/nazorat" />
        <StatCard label="Faol" value={s.by_status.active ?? 0} icon={BookOpenCheck} accent="mint" href="/ensiklopediyalar/nazorat?holat=active" />
        <StatCard label="Tekshiruvda" value={s.by_status.pending_review ?? 0} icon={ClipboardList} accent="sky" href="/ensiklopediyalar/nazorat?holat=pending_review" />
        <StatCard label="Ko‘rib chiqilmagan so‘rov" value={s.pending_requests} icon={Inbox} accent="amber" href="/ensiklopediyalar/havolalar?holat=submitted" />
        <StatCard label="Global a’zolar (noyob odam)" value={s.unique_members} icon={Users} accent="brand" />
        <StatCard label="Jami a’zoliklar" value={s.memberships} icon={Building2} accent="lavender" />
        <StatCard label="Nashr etilgan profillar" value={s.published_profiles} icon={UserCheck} accent="green" />
        <StatCard label="Faol administratorlar" value={s.active_admins} icon={ShieldCheck} accent="peach" href="/ensiklopediyalar/administratorlar" />
      </section>
      <p className="mt-3 text-sm text-ink-soft">
        Bir odam uchta ensiklopediyaga a’zo bo‘lsa, u 1 ta global a’zo va 3 ta a’zolik bo‘lib hisoblanadi. Tashkilotlardagi a’zoliklar: <b className="text-ink">{formatNumber(s.org_memberships)}</b>.
        Kutilayotgan arizalar: <b className="text-ink">{formatNumber(s.open_applications)}</b>, so‘nggi 7 kunda kelgani: <b className="text-ink">{formatNumber(s.applications_7d)}</b>.
      </p>
      <section className="mt-6 grid gap-4 xl:grid-cols-2">
        <ChartCard title="Yangi a’zoliklar" subtitle="Oylar bo‘yicha, so‘nggi 12 oy"><ViewsAreaChart data={s.growth.map((g) => ({ label: month(g.label), value: g.memberships }))} /></ChartCard>
        <ChartCard title="Yangi ensiklopediyalar" subtitle="Oylar bo‘yicha, so‘nggi 12 oy"><ViewsAreaChart data={s.growth.map((g) => ({ label: month(g.label), value: g.encyclopedias }))} /></ChartCard>
        <ChartCard title="A’zolar soni" subtitle="Faol ensiklopediyalar, eng ko‘p 10 tasi"><CategoryBarChart data={s.top_organizations.map((o) => ({ label: o.label, value: o.value }))} /></ChartCard>
        {organizations > 0 ? (
          <div className="grid gap-4">
            <ChartCard title="Tashkilot turlari"><CategoryBarChart data={s.by_type} /></ChartCard>
            <ChartCard title="Davlatlar"><CategoryBarChart data={s.by_country.map((c) => ({ label: countryName(c.label), value: c.value }))} /></ChartCard>
          </div>
        ) : (
          <div className="flex flex-col items-start justify-center rounded-card border border-dashed border-line-strong bg-card p-8">
            <h2 className="text-lg font-bold text-ink">Hali birorta tashkilot qo‘shilmagan</h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-ink-soft">Birinchi ensiklopediyani o‘zingiz yarating yoki tashkilot vakiliga anketa havolasini yuboring. Tur va davlat bo‘yicha taqsimot shundan keyin ko‘rinadi.</p>
            <Link href="/ensiklopediyalar/yangi" className="mt-4 inline-flex h-10 items-center rounded-[14px] bg-brand px-4 text-sm font-bold text-white">Yangi ensiklopediya</Link>
          </div>
        )}
      </section>
    </>
  );
}
