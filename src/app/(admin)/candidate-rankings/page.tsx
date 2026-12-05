import { Download, Trophy } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CANDIDATE_RANKING_SORTS, parseCandidateRankingFilters, type CandidateRankingRow, type RankingSearchParams } from "@/lib/candidate-rankings";
import { loadCandidateRankings } from "@/lib/candidate-rankings-data";
import { PAGE_SIZE } from "@/lib/list";
import { formatDate, formatNumber } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { CandidateMiniCard, StatusBadge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";

import { AutoRankingFilters } from "./auto-filters";

export const metadata = { title: "Nomzodlar Reytingi" };
export const dynamic = "force-dynamic";
const inputClass = "mt-1 h-10 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink focus:outline-2 focus:outline-brand/40";
const buttonClass = "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-card px-4 text-sm font-bold text-ink hover:border-brand/50";
const scoreText = (score: number) => formatNumber(Math.round(score * 100) / 100);

export default async function CandidateRankingsPage({ searchParams }: { searchParams: Promise<RankingSearchParams> }) {
  const ctx = await requirePermission("rankings.view");
  await requirePermission("candidates.view");
  const sp = await searchParams;
  const filters = parseCandidateRankingFilters(sp);
  const admin = createSupabaseAdminClient();
  const [result, regionsResult] = await Promise.allSettled([
    loadCandidateRankings(filters),
    admin.from("regions").select("id,name").order("sort_order").throwOnError(),
  ]);
  const data = result.status === "fulfilled" ? result.value : null;
  const regions = regionsResult.status === "fulfilled" ? regionsResult.value.data ?? [] : [];
  const failed = !data || regionsResult.status === "rejected";
  const exportParams = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (value !== undefined && key !== "page") exportParams.set(key, Array.isArray(value) ? value[0] : value);
  }
  const page = data?.page ?? 1;
  const rows = data?.rows ?? [];
  const columns: Column<CandidateRankingRow>[] = [
    { key: "candidate", header: "Nomzod", render: row => <CandidateMiniCard name={row.full_name} avatarUrl={row.avatar_url} meta={`/${row.slug}`} /> },
    { key: "rank", header: "Umumiy o‘rin", render: row => <span className="font-semibold">{row.position === null ? "Hisoblanmagan" : `#${row.position}`}</span> },
    { key: "score", header: "Jami ball", render: row => <span className="font-display text-lg font-bold text-brand">{scoreText(row.total_score)}</span> },
    { key: "region", header: "Hudud", render: row => <span className="text-ink-soft">{row.regions?.name ?? "—"}{row.current_location && <span className="mt-1 block text-xs">{row.current_location}</span>}</span> },
    { key: "status", header: "Holati", render: row => <StatusBadge status={row.status} /> },
    { key: "created", header: "Qo‘shilgan sana", render: row => <span className="text-xs text-ink-soft">{formatDate(row.created_at, true)}</span> },
  ];
  return <>
    <PageHeader title="Nomzodlar Reytingi" description="Nashr etilgan nomzodlarni ball, hudud va qo‘shilgan sana bo‘yicha saralang." breadcrumbs={[{ label: "Nomzodlar Reytingi" }]} actions={hasPermission(ctx.roles, "export.run") && !failed ? <a className={buttonClass} href={`/api/export/candidate-rankings?${exportParams}`}><Download className="h-4 w-4" />CSV yuklash</a> : undefined} />
    <AutoRankingFilters>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-ink-soft">Qidirish<input className={inputClass} type="search" name="q" defaultValue={filters.q} maxLength={200} placeholder="Ism-familiya yoki slug…" /></label>
        <label className="text-xs font-semibold text-ink-soft">Saralash<select className={inputClass} name="sort" defaultValue={filters.sort}>{CANDIDATE_RANKING_SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-xs font-semibold text-ink-soft">Hudud<select className={inputClass} name="region" defaultValue={filters.region}><option value="">Barcha hududlar</option>{regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label>
        <label className="text-xs font-semibold text-ink-soft">Ballar teng bo‘lganda<select className={inputClass} name="dateOrder" defaultValue={filters.dateOrder}><option value="newest">Yangilar tepada</option><option value="oldest">Eskilar tepada</option></select></label>
        <label className="text-xs font-semibold text-ink-soft">Eng kam ball<input className={inputClass} type="number" name="min" min="0" step="any" defaultValue={filters.min ?? ""} placeholder="0" /></label>
        <label className="text-xs font-semibold text-ink-soft">Eng ko‘p ball<input className={inputClass} type="number" name="max" min="0" step="any" defaultValue={filters.max ?? ""} placeholder="Chegarasiz" /></label>
        <label className="text-xs font-semibold text-ink-soft">Qo‘shilgan sana: dan<input className={inputClass} type="date" name="from" defaultValue={filters.from} /></label>
        <label className="text-xs font-semibold text-ink-soft">Qo‘shilgan sana: gacha<input className={inputClass} type="date" name="to" defaultValue={filters.to} /></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="mr-auto flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="zero" value="1" defaultChecked={filters.zero} className="h-4 w-4 accent-brand" />Faqat 0 ballilar</label>
      </div>
    </AutoRankingFilters>
    {failed ? <EmptyState icon={<Trophy className="h-7 w-7" />} title="Reytingni yuklab bo‘lmadi" description="Sahifani yangilab, qayta urinib ko‘ring." /> : data && <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[ ["Filtrdan keyin qolgan nomzodlar", `${formatNumber(data.total)} ta`], ["0 ballilar", formatNumber(data.zeroCount)], ["O‘rtacha ball", scoreText(data.average)] ].map(([label, value]) => <div key={label} className="rounded-card border border-line bg-card p-4 shadow-card"><p className="text-xs text-ink-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-ink">{value}</p></div>)}
      </div>
      <p className="mb-3 text-xs text-ink-soft">Faqat nashr etilgan nomzodlar. Avval ball, ballar teng bo‘lganda qo‘shilgan sana bo‘yicha saralanadi. Son barcha filtrlar qo‘llangandan keyingi jami natijani ko‘rsatadi, faqat shu sahifadagi 20 tani emas. Filtrlar avtomatik qo‘llanadi. O‘rin — umumiy reytingdagi o‘rin. Reytingi hisoblanmagan nomzodlar 0 ball bilan ko‘rsatiladi.</p>
      <DataTable rowPrefetch={false} columns={columns} rows={rows} rowHref={row => `/candidates/${row.id}`} empty={<EmptyState icon={<Trophy className="h-7 w-7" />} title="Nomzodlar topilmadi" description="Filtrlarni o‘zgartiring yoki tozalang." />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} prefetch={false} />
    </>}
  </>;
}
