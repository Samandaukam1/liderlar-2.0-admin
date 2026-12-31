import Link from "next/link";
import { Award, CalendarDays, Check, Circle, ClipboardList, FileText, UserCheck, Users } from "lucide-react";
import { ChartCard, StatCard } from "@/components/admin/cards";
import { CategoryBarChart, ViewsAreaChart } from "@/components/admin/charts";
import { PageHeader } from "@/components/admin/page-header";
import { Card } from "@/components/ui/primitives";
import { TelegramConnect } from "@/components/encyclopedia/org-forms";
import { requireOrg } from "@/lib/encyclopedia/context";
import { loadOrgStats } from "@/lib/encyclopedia/org-data";
import type { SlugPage } from "@/lib/encyclopedia/page-types";

export const metadata = { title: "Dashboard" };

export default async function OrganizationDashboard({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug);
  const { org, db } = ctx;
  const [stats, branding, admin] = await Promise.all([
    loadOrgStats(ctx),
    db.from("encyclopedia_branding").select("published_version").eq("encyclopedia_id", org.id).maybeSingle(),
    org.admin_id ? db.from("encyclopedia_admins").select("telegram_id").eq("id", org.admin_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const base = `/tashkilot/${org.slug}`;
  const telegram = Boolean(admin.data?.telegram_id);
  const steps = [
    { done: Boolean(org.logo_url), label: "Logotip yuklash", href: `${base}/brendlash`, show: ctx.can("branding.manage") },
    { done: Boolean(branding.data?.published_version), label: "Brendni nashr qilish", href: `${base}/brendlash`, show: ctx.can("branding.publish") },
    { done: stats.applications.approved + stats.applications.open + stats.applications.link_sent > 0, label: "Birinchi nomzodga anketa yuborish", href: `${base}/arizalar`, show: ctx.can("applications.link") && ctx.moduleOn("applications") },
    { done: stats.members.published > 0, label: "Birinchi a’zoni nashr qilish", href: `${base}/nomzodlar`, show: ctx.can("members.publish") && ctx.moduleOn("candidates") },
  ].filter((s) => s.show);
  const remaining = steps.filter((s) => !s.done).length;

  return (
    <>
      <PageHeader title={org.short_name} description={`${org.name}, ${org.type_name.toLowerCase()}`} />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {ctx.moduleOn("candidates") ? <><StatCard label="Tasdiqlangan a’zolar" value={stats.members.approved} icon={Users} href={ctx.can("members.view") ? `${base}/nomzodlar?holat=approved` : undefined} /><StatCard label="Saytda nashr etilgan" value={stats.members.published} icon={UserCheck} accent="mint" /></> : null}
        {ctx.moduleOn("applications") ? <StatCard label="Kutilayotgan arizalar" value={stats.applications.open} icon={ClipboardList} accent="amber" href={ctx.can("applications.view") ? `${base}/arizalar?holat=submitted` : undefined} /> : null}
        {ctx.moduleOn("articles") ? <StatCard label="Nashrdagi maqolalar" value={stats.articles} icon={FileText} accent="lavender" href={ctx.can("articles.view") ? `${base}/maqolalar` : undefined} /> : null}
        {ctx.moduleOn("events") ? <StatCard label="Kelgusi tadbirlar" value={stats.events} icon={CalendarDays} accent="sky" href={ctx.can("events.view") ? `${base}/tadbirlar` : undefined} /> : null}
        {ctx.moduleOn("certificates") ? <StatCard label="Amaldagi sertifikatlar" value={stats.certificates} icon={Award} accent="peach" href={ctx.can("certificates.view") ? `${base}/sertifikatlar` : undefined} /> : null}
      </section>
      <div className="mt-6 grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <div className="grid gap-4">
          <ChartCard title="Yangi a’zolar" subtitle="Oylar bo‘yicha, so‘nggi 12 oy"><ViewsAreaChart data={stats.growth} /></ChartCard>
          {stats.faculties.length ? <ChartCard title="Fakultet va yo‘nalishlar" subtitle="Tasdiqlangan a’zolar"><CategoryBarChart data={stats.faculties} /></ChartCard> : null}
        </div>
        <div className="grid gap-4">
          {remaining > 0 ? (
            <Card>
              <h2 className="mb-3 text-base font-bold text-ink">Ishga tushirish</h2>
              <ul className="space-y-1">{steps.map((s) => (
                <li key={s.label}><Link href={s.href} className="flex items-center gap-3 rounded-[12px] px-2 py-2 text-sm transition hover:bg-brand/5">
                  {s.done ? <Check className="h-4 w-4 text-[#1d8a6b]" aria-label="Bajarilgan" /> : <Circle className="h-4 w-4 text-ink-soft/50" aria-label="Bajarilmagan" />}
                  <span className={s.done ? "text-ink-soft line-through" : "font-semibold text-ink"}>{s.label}</span>
                </Link></li>
              ))}</ul>
            </Card>
          ) : null}
          {org.admin_id && ctx.can("applications.view") ? <TelegramConnect slug={org.slug} connected={telegram} /> : null}
        </div>
      </div>
    </>
  );
}
