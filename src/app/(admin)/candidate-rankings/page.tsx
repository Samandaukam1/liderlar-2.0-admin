import { RankingSearchInput } from "./search-input";
import { Eye, Trophy } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CANDIDATE_RANKING_SORTS, parseCandidateRankingFilters, type CandidateRankingRow, type RankingSearchParams } from "@/lib/candidate-rankings";
import type { WithProfileViews } from "@/lib/candidate-ranking-views";
import { loadCandidateRankings } from "@/lib/candidate-rankings-data";
import { PAGE_SIZE } from "@/lib/list";
import { formatDate, formatNumber } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { CandidateMiniCard, StatusBadge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";

import { RankingExportButton } from "./export-button";
import { AutoRankingFilters } from "./auto-filters";

export const metadata = { title: "Nomzodlar Reytingi" };
export const dynamic = "force-dynamic";
const inputClass = "mt-1 h-10 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink focus:outline-2 focus:outline-brand/40";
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
  const columns: Column<WithProfileViews<CandidateRankingRow>>[] = [
    { key: "candidate", header: "Nomzod", render: row => <CandidateMiniCard name={row.full_name} avatarUrl={row.avatar_url} meta={`/${row.slug}`} /> },
    { key: "rank", header: "Umumiy o‘rin", render: row => <span className="font-semibold">{row.position === null ? "Hisoblanmagan" : `#${row.position}`}</span> },
    { key: "score", header: "Jami ball", render: row => <span className="font-display text-lg font-bold text-brand">{scoreText(row.total_score)}</span> },
    { key: "views", header: "Profil ko‘rishlari", render: row => <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-ink" title={row.profile_view_count === null ? "Ko‘rishlar soni yuklanmadi" : "Profilning jami sanalgan ko‘rishlari"}><Eye className="h-4 w-4 text-ink-soft" aria-hidden="true" />{row.profile_view_count === null ? "—" : formatNumber(row.profile_view_count)}</span> },
    { key: "region", header: "Hudud", render: row => <span className="text-ink-soft">{row.regions?.name ?? "—"}{row.current_location && <span className="mt-1 block text-xs">{row.current_location}</span>}</span> },
    { key: "status", header: "Holati", render: row => <StatusBadge status={row.status} /> },
    { key: "created", header: "Qo‘shilgan sana", render: row => <span className="text-xs text-ink-soft">{formatDate(row.created_at, true)}</span> },
  ];
  return <>
    <PageHeader title="Nomzodlar Reytingi" description="Nashr etilgan nomzodlarni ball, profil ko‘rishlari, hudud va qo‘shilgan sana bo‘yicha saralang." breadcrumbs={[{ label: "Nomzodlar Reytingi" }]} actions={hasPermission(ctx.roles, "export.run") && !failed ? <RankingExportButton key={exportParams.toString()} href={`/api/export/candidate-rankings-txt?${exportParams}`} /> : undefined} />
    <AutoRankingFilters>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-ink-soft">Qidirish<RankingSearchInput className={inputClass} initialValue={filters.q} /></label>
        <label className="text-xs font-semibold text-ink-soft">Saralash<select className={inputClass} name="sort" defaultValue={filters.sort}>{CANDIDATE_RANKING_SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-xs font-semibold text-ink-soft">Hudud<select className={inputClass} name="region" defaultValue={filters.region}><option value="">Barcha hududlar</option>{regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label>
        <label className="text-xs font-semibold text-ink-soft">Natijalar teng bo‘lganda<select className={inputClass} name="dateOrder" defaultValue={filters.dateOrder}><option value="newest">Yangilar tepada</option><option value="oldest">Eskilar tepada</option></select></label>
        <label className="text-xs font-semibold text-ink-soft">Eng kam ball<input className={inputClass} type="number" name="min" min="0" step="any" defaultValue={filters.min ?? ""} placeholder="0" /></label>
        <label className="text-xs font-semibold text-ink-soft">Eng ko‘p ball<input className={inputClass} type="number" name="max" min="0" step="any" defaultValue={filters.max ?? ""} placeholder="Chegarasiz" /></label>
        <label className="text-xs font-semibold text-ink-soft">Eng kam ko‘rish<input className={inputClass} type="number" name="minViews" min="0" step="1" max={Number.MAX_SAFE_INTEGER} defaultValue={filters.minViews ?? ""} placeholder="0" /></label>
        <label className="text-xs font-semibold text-ink-soft">Eng ko‘p ko‘rish<input className={inputClass} type="number" name="maxViews" min="0" step="1" max={Number.MAX_SAFE_INTEGER} defaultValue={filters.maxViews ?? ""} placeholder="Chegarasiz" /></label>
        <label className="text-xs font-semibold text-ink-soft">Qo‘shilgan sana: dan<input className={inputClass} type="date" name="from" defaultValue={filters.from} /></label>
        <label className="text-xs font-semibold text-ink-soft">Qo‘shilgan sana: gacha<input className={inputClass} type="date" name="to" defaultValue={filters.to} /></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="zero" value="1" defaultChecked={filters.zero} className="h-4 w-4 accent-brand" />Faqat 0 ballilar</label>
        <label className="mr-auto flex items-center gap-2 text-sm text-ink"><input type="checkbox" name="zeroViews" value="1" defaultChecked={filters.zeroViews} className="h-4 w-4 accent-brand" />Faqat 0 ko‘rishlilar</label>
      </div>
    </AutoRankingFilters>
    {failed ? <EmptyState icon={<Trophy className="h-7 w-7" />} title="Reytingni yuklab bo‘lmadi" description="Sahifani yangilab, qayta urinib ko‘ring." /> : data && <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[ ["Filtrdan keyin qolgan nomzodlar", `${formatNumber(data.total)} ta`], ["0 ballilar", formatNumber(data.zeroCount)], ["O‘rtacha ball", scoreText(data.average)] ].map(([label, value]) => <div key={label} className="rounded-card border border-line bg-card p-4 shadow-card"><p className="text-xs text-ink-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-ink">{value}</p></div>)}
      </div>
      <p className="mb-3 text-xs text-ink-soft">Faqat nashr etilgan nomzodlar. Tanlangan ball yoki ko‘rishlar bo‘yicha, ular teng bo‘lganda qo‘shilgan sana bo‘yicha saralanadi. Son barcha filtrlar qo‘llangandan keyingi jami natijani ko‘rsatadi, faqat shu sahifadagi 20 tani emas. Filtrlar avtomatik qo‘llanadi. O‘rin — umumiy reytingdagi o‘rin. Reytingi hisoblanmagan nomzodlar 0 ball bilan ko‘rsatiladi.</p>
      <p className="mb-3 text-xs text-ink-soft">Profil ko‘rishlari — jami sanalgan ko‘rishlar. Bir tashrifchi boshqa kuni yana kirsa, qayta sanalishi mumkin; bu alohida odamlarning jami soni emas.</p>
      {data.viewCountsUnavailable && <p role="status" className="mb-3 text-xs text-coral">Ayrim profil ko‘rishlarini yuklab bo‘lmadi. Ular “—” bilan ko‘rsatilgan. Sahifani yangilab qayta urinib ko‘ring.</p>}
      <DataTable rowPrefetch={false} columns={columns} rows={rows} rowHref={row => `/candidates/${row.id}`} empty={<EmptyState icon={<Trophy className="h-7 w-7" />} title="Nomzodlar topilmadi" description="Filtrlarni o‘zgartiring yoki tozalang." />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} prefetch={false} />
    </>}
  </>;
}
