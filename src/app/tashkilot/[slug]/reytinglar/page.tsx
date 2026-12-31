import Link from "next/link";
import { Trophy } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { CandidateMiniCard } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { Panelled, PointsForm } from "@/components/encyclopedia/org-forms";
import { requireOrg } from "@/lib/encyclopedia/context";
import { loadMembers, memberNames, type MemberRow } from "@/lib/encyclopedia/org-data";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatNumber, timeAgo } from "@/lib/utils";

export const metadata = { title: "Reytinglar" };

export default async function RankingsPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "rankings.view", "rankings");
  const { page, q } = parseListParams(await searchParams);
  const [{ rows, total }, recentResult] = await Promise.all([
    loadMembers(ctx, { q: q.slice(0, 80), status: "approved", sort: "points", page }),
    ctx.db.from("encyclopedia_point_entries").select("id, membership_id, points, reason, created_at").eq("encyclopedia_id", ctx.org.id).order("created_at", { ascending: false }).limit(12),
  ]);
  const recent = (must(recentResult) ?? []) as { id: string; membership_id: string; points: number; reason: string; created_at: string }[];
  const names = await memberNames(ctx, recent.map((r) => r.membership_id));
  const base = `/tashkilot/${ctx.org.slug}`;
  const canOpen = ctx.can("members.view") && ctx.moduleOn("candidates");
  const columns: Column<MemberRow>[] = [
    { key: "name", header: "A’zo", render: (r) => <CandidateMiniCard name={r.full_name ?? "Ism yo‘q"} avatarUrl={r.avatar_url} meta={r.faculty ?? r.position_title} /> },
    { key: "points", header: "Ball", render: (r) => <b className="text-base text-ink">{formatNumber(r.points)}</b> },
    { key: "site", header: "Saytda", desktopOnly: true, render: (r) => <span className="text-ink-soft">{r.is_published ? "Ko‘rinadi" : "Yashirin"}</span> },
    ...(ctx.can("rankings.manage") ? [{ key: "add", header: "", action: true, className: "text-right", render: (r: MemberRow) => <PointsForm slug={ctx.org.slug} member={{ id: r.id, name: r.full_name ?? "Ism yo‘q", meta: r.faculty ?? "" }} /> }] : []),
  ];
  return (
    <>
      <PageHeader title="Reytinglar" description="Ichki reyting faqat shu tashkilot bergan ballardan yig‘iladi. Liderlar.uz umumiy reytingiga ta’sir qilmaydi." actions={ctx.can("rankings.manage") ? <PointsForm slug={ctx.org.slug} /> : null} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <DataTableToolbar searchPlaceholder="A’zo ismi…" />
          <DataTable columns={columns} rows={rows} rowHref={canOpen ? (r) => `${base}/nomzodlar/${r.id}` : undefined} empty={<EmptyState icon={<Trophy className="h-7 w-7" />} title={q ? "A’zo topilmadi" : "Reyting bo‘sh"} description="Reyting tasdiqlangan a’zolarga ball berilgach shakllanadi." />} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} />
        </div>
        <Panelled title="Oxirgi ballar">
          {recent.length ? <ul className="space-y-3">{recent.map((r) => (
            <li key={r.id} className="flex gap-3 text-sm"><b className={r.points > 0 ? "w-12 shrink-0 text-[#1d8a6b]" : "w-12 shrink-0 text-[#c43d3d]"}>{r.points > 0 ? "+" : ""}{r.points}</b>
              <span className="min-w-0">{canOpen ? <Link href={`${base}/nomzodlar/${r.membership_id}`} className="font-bold text-ink hover:text-brand">{names.get(r.membership_id)}</Link> : <b className="text-ink">{names.get(r.membership_id)}</b>}<span className="block text-ink-soft">{r.reason}, {timeAgo(r.created_at)}</span></span></li>
          ))}</ul> : <p className="text-sm text-ink-soft">Hali ball berilmagan.</p>}
        </Panelled>
      </div>
    </>
  );
}
