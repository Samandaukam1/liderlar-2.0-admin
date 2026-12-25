import { RankingReviewState } from "./review-state";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isCandidateReviewState, type CandidateReviewState } from "@/lib/candidate-review";
import { RankingSearchInput } from "./search-input";
import { Eye, Trophy } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { CANDIDATE_RANKING_SORTS, parseCandidateRankingFilters, type CandidateRankingRow, type RankingSearchParams } from "@/lib/candidate-rankings";
import type { WithProfileViews } from "@/lib/candidate-ranking-views";
import { loadCandidateRankings, loadCandidateReviewCounts } from "@/lib/candidate-rankings-data";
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
  const rawParams = await searchParams;
  const sp: RankingSearchParams = Object.fromEntries(
    ["q", "sort", "minViews", "maxViews", "page"]
      .filter(key => rawParams[key] !== undefined)
      .map(key => [key, rawParams[key]]),
  );
  sp.sort = sp.sort === "views_desc" ? "views_desc" : "views_asc";
  sp.maxViews ??= "20";
  const filters = parseCandidateRankingFilters(sp);
  const [result, reviewCountsResult] = await Promise.allSettled([loadCandidateRankings(filters), loadCandidateReviewCounts(filters)]);
  const reviewCounts = reviewCountsResult.status === "fulfilled" ? reviewCountsResult.value : null;
  const data = result.status === "fulfilled" ? result.value : null;
  const failed = !data;
  const exportParams = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (value !== undefined && key !== "page") exportParams.set(key, Array.isArray(value) ? value[0] : value);
  }
  const page = data?.page ?? 1;
  const rows = data?.rows ?? [];
  const reviews = new Map<string, CandidateReviewState>();
  let reviewsUnavailable = false;
  if (rows.length) {
    try {
      const { data: states, error } = await createSupabaseAdminClient().from("candidate_ranking_reviews").select("candidate_id,state").in("candidate_id", rows.map(row => row.id));
      if (error || !states) reviewsUnavailable = true;
      else for (const row of states) {
        if (!isCandidateReviewState(row.state)) { reviewsUnavailable = true; break; }
        reviews.set(row.candidate_id, row.state);
      }
    } catch { reviewsUnavailable = true; }
  }
  const columns: Column<WithProfileViews<CandidateRankingRow>>[] = [
    { key: "candidate", header: "Nomzod", render: row => <CandidateMiniCard name={row.full_name} avatarUrl={row.avatar_url} meta={`/${row.slug}`} /> },
    { key: "rank", header: "Umumiy o‘rin", render: row => <span className="font-semibold">{row.position === null ? "Hisoblanmagan" : `#${row.position}`}</span> },
    { key: "score", header: "Jami ball", render: row => <span className="font-display text-lg font-bold text-brand">{scoreText(row.total_score)}</span> },
    { key: "views", header: "Profil ko‘rishlari", render: row => <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-ink" title={row.profile_view_count === null ? "Ko‘rishlar soni yuklanmadi" : "Profilning jami sanalgan ko‘rishlari"}><Eye className="h-4 w-4 text-ink-soft" aria-hidden="true" />{row.profile_view_count === null ? "—" : formatNumber(row.profile_view_count)}</span> },
    { key: "review", header: "Tekshiruv holati", render: row => <RankingReviewState state={reviewsUnavailable ? null : reviews.get(row.id) ?? "pending"} /> },
    { key: "status", header: "Holati", render: row => <StatusBadge status={row.status} /> },
    { key: "created", header: "Qo‘shilgan sana", render: row => <span className="text-xs text-ink-soft">{formatDate(row.created_at, true)}</span> },
  ];
  return <>
    <PageHeader title="Nomzodlar Reytingi" description="Nashr etilgan nomzodlarni profil ko‘rishlari bo‘yicha saralang." breadcrumbs={[{ label: "Nomzodlar Reytingi" }]} actions={hasPermission(ctx.roles, "export.run") && hasPermission(ctx.roles, "candidates.edit") && !failed ? <RankingExportButton key={exportParams.toString()} href={`/api/export/candidate-rankings-txt?${exportParams}`} /> : undefined} />
    <AutoRankingFilters>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-ink-soft">Qidirish<RankingSearchInput className={inputClass} initialValue={filters.q} /></label>
        <label className="text-xs font-semibold text-ink-soft">Saralash<select className={inputClass} name="sort" defaultValue={filters.sort}>{CANDIDATE_RANKING_SORTS.filter(([value]) => value.startsWith("views_")).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-xs font-semibold text-ink-soft">Eng kam ko‘rish<input className={inputClass} type="number" name="minViews" min="0" step="1" max={Number.MAX_SAFE_INTEGER} defaultValue={filters.minViews ?? ""} placeholder="0" /></label>
        <label className="text-xs font-semibold text-ink-soft">Eng ko‘p ko‘rish<input className={inputClass} type="number" name="maxViews" min="0" step="1" max={Number.MAX_SAFE_INTEGER} defaultValue={filters.maxViews ?? ""} placeholder="Chegarasiz" /></label>
      </div>
    </AutoRankingFilters>
    {failed ? <EmptyState icon={<Trophy className="h-7 w-7" />} title="Reytingni yuklab bo‘lmadi" description="Sahifani yangilab, qayta urinib ko‘ring." /> : data && <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[ ["Filtrdan keyin qolgan nomzodlar", `${formatNumber(data.total)} ta`], ["Ko‘rib chiqilishi kerak", reviewCounts ? formatNumber(reviewCounts.pending) : "—"], ["Ko‘rilmoqda", reviewCounts ? formatNumber(reviewCounts.reviewing) : "—"] ].map(([label, value]) => <div key={label} className="rounded-card border border-line bg-card p-4 shadow-card"><p className="text-xs text-ink-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-ink">{value}</p></div>)}
      </div>
      {!reviewCounts && <p role="status" className="mb-3 text-xs text-coral">Tekshiruv sonlari yuklanmadi. Migrationlarni tekshirib, sahifani yangilang.</p>}
      <p className="mb-3 text-xs text-ink-soft">Faqat nashr etilgan nomzodlar. Tanlangan ko‘rishlar tartibi bo‘yicha, ular teng bo‘lganda qo‘shilgan sana bo‘yicha saralanadi. Son barcha filtrlar qo‘llangandan keyingi jami natijani ko‘rsatadi, faqat shu sahifadagi 20 tani emas. Filtrlar avtomatik qo‘llanadi. O‘rin — umumiy reytingdagi o‘rin. Reytingi hisoblanmagan nomzodlar 0 ball bilan ko‘rsatiladi.</p>
      <p className="mb-3 text-xs text-ink-soft">Profil ko‘rishlari — jami sanalgan ko‘rishlar. Bir tashrifchi boshqa kuni yana kirsa, qayta sanalishi mumkin; bu alohida odamlarning jami soni emas.</p>
      {data.viewCountsUnavailable && <p role="status" className="mb-3 text-xs text-coral">Ayrim profil ko‘rishlarini yuklab bo‘lmadi. Ular “—” bilan ko‘rsatilgan. Sahifani yangilab qayta urinib ko‘ring.</p>}
      {reviewsUnavailable && <p role="status" className="mb-3 text-xs text-coral">Tekshiruv holatlari yuklanmadi. Yangi migration bajarilganini tekshiring va sahifani yangilang.</p>}
      <DataTable rowPrefetch={false} columns={columns} rows={rows} rowHref={row => `/candidates/${row.id}`} empty={<EmptyState icon={<Trophy className="h-7 w-7" />} title="Nomzodlar topilmadi" description="Filtrlarni o‘zgartiring yoki tozalang." />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} prefetch={false} />
    </>}
  </>;
}
