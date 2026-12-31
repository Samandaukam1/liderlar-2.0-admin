import { ChartCard, StatCard } from "@/components/admin/cards";
import { CategoryBarChart, ViewsAreaChart } from "@/components/admin/charts";
import { PageHeader } from "@/components/admin/page-header";
import { EmptyState } from "@/components/ui/feedback";
import { requireOrg } from "@/lib/encyclopedia/context";
import { loadOrgStats } from "@/lib/encyclopedia/org-data";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { BarChart3, ClipboardCheck, KeyRound, UserMinus, UserX } from "lucide-react";

export const metadata = { title: "Statistika" };

export default async function OrganizationStatistics({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "statistics.view", "statistics");
  const stats = await loadOrgStats(ctx);
  const decided = stats.applications.approved + stats.applications.rejected;
  return (
    <>
      <PageHeader title="Statistika" description="Faqat shu tashkilotning bazadagi haqiqiy ma’lumotlari." />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Liderlar akkaunti bor a’zolar" value={stats.members.with_account} icon={KeyRound} />
        <StatCard label="30 kunda kelgan arizalar" value={stats.applications.last_30_days} icon={ClipboardCheck} accent="sky" />
        <StatCard label="To‘xtatilgan a’zolar" value={stats.members.suspended} icon={UserX} accent="peach" />
        <StatCard label="Sobiq a’zolar" value={stats.members.former} icon={UserMinus} accent="neutral" />
      </section>
      <section className="mt-6 grid gap-4 xl:grid-cols-2">
        <ChartCard title="A’zolar o‘sishi" subtitle="Oylar bo‘yicha, so‘nggi 12 oy"><ViewsAreaChart data={stats.growth} /></ChartCard>
        <ChartCard title="Arizalar natijasi" subtitle={decided ? `Ko‘rib chiqilgan ${decided} ta arizadan ${Math.round((stats.applications.approved / decided) * 100)}% tasdiqlangan` : "Hali ko‘rib chiqilgan ariza yo‘q"}>
          {stats.applications.approved + stats.applications.open + stats.applications.link_sent + stats.applications.rejected === 0 ? <EmptyState icon={<BarChart3 className="h-7 w-7" />} title="Hali ariza yo‘q" description="Nomzodga havola yuborilgach, natija shu yerda chiqadi." /> : <CategoryBarChart data={[{ label: "Tasdiqlangan", value: stats.applications.approved }, { label: "Kutilmoqda", value: stats.applications.open }, { label: "Havola yuborilgan", value: stats.applications.link_sent }, { label: "Rad etilgan", value: stats.applications.rejected }]} />}
        </ChartCard>
        <ChartCard title="Fakultet va yo‘nalishlar" subtitle="Tasdiqlangan a’zolar">
          {stats.faculties.length ? <CategoryBarChart data={stats.faculties} /> : <EmptyState icon={<BarChart3 className="h-7 w-7" />} title="Ma’lumot yo‘q" description="A’zolarga fakultet yoki yo‘nalish yozilgach, taqsimot shu yerda chiqadi." />}
        </ChartCard>
      </section>
    </>
  );
}
