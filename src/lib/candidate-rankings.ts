import { candidateMatchesSearch } from "./candidate-script-search.ts";

export const CANDIDATE_RANKING_STATUSES = [
  ["draft", "Qoralama"], ["intake", "Anketa qabul qilindi"],
  ["ai_processing", "AI qayta ishlamoqda"], ["review", "Tekshiruvda"],
  ["published", "Nashr etilgan"], ["rejected", "Rad etilgan"], ["archived", "Arxivlangan"],
] as const;
export const CANDIDATE_RANKING_SORTS = [
  ["score_asc", "Bali pastlar tepada"], ["score_desc", "Bali yuqorilar tepada"],
  ["views_desc", "Ko‘rishlari ko‘plar tepada"], ["views_asc", "Ko‘rishlari kamlar tepada"],
] as const;

export interface CandidateRankingRow {
  id: string;
  full_name: string;
  slug: string;
  avatar_url: string | null;
  region_id: string | null;
  regions: { name: string } | null;
  current_location: string | null;
  status: string;
  created_at: string;
  deleted_at: string | null;
  total_score: number;
  position: number | null;
  profile_view_count?: number | null;
}
export type RankingSearchParams = Record<string, string | string[] | undefined>;

export function parseCandidateRankingFilters(sp: RankingSearchParams) {
  const one = (key: string) => (Array.isArray(sp[key]) ? sp[key][0] : sp[key] ?? "").trim();
  const number = (key: string) => {
    const value = one(key);
    return value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
  };
  const date = (key: string) => {
    const value = one(key);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : "";
  };
  const sort = one("sort");
  return {
    q: one("q").slice(0, 200), region: one("region"),
    dateOrder: one("dateOrder") === "oldest" ? "oldest" : "newest",
    sort: CANDIDATE_RANKING_SORTS.some(([value]) => value === sort) ? sort : "score_asc",
    min: number("min"), max: number("max"), zero: one("zero") === "1",
    minViews: Number.isSafeInteger(number("minViews")) ? number("minViews") : null,
    maxViews: Number.isSafeInteger(number("maxViews")) ? number("maxViews") : null,
    zeroViews: one("zeroViews") === "1",
    from: date("from"), to: date("to"),
    page: Math.max(1, Math.min(1_000_000, Math.trunc(number("page") ?? 1))),
  };
}
export type CandidateRankingFilters = ReturnType<typeof parseCandidateRankingFilters>;

/** Apply filters and sorting to the complete result before pagination or export. */
export function selectCandidateRankings(rows: CandidateRankingRow[], filters: CandidateRankingFilters) {
  const selected = rows.filter(row => {
    if (row.deleted_at || row.status !== "published") return false;
    if (filters.region && row.region_id !== filters.region) return false;
    if (filters.q && !candidateMatchesSearch(row, filters.q)) return false;
    if (filters.zero && row.total_score !== 0) return false;
    if (filters.min !== null && row.total_score < filters.min) return false;
    if (filters.max !== null && row.total_score > filters.max) return false;
    const views = row.profile_view_count ?? 0;
    if (filters.zeroViews && views !== 0) return false;
    if (filters.minViews !== null && views < filters.minViews) return false;
    if (filters.maxViews !== null && views > filters.maxViews) return false;
    // Date inputs represent complete calendar days in Tashkent (UTC+05:00).
    const created = Date.parse(row.created_at);
    if (filters.from && created < Date.parse(`${filters.from}T00:00:00+05:00`)) return false;
    if (filters.to && created >= Date.parse(`${filters.to}T00:00:00+05:00`) + 86_400_000) return false;
    return true;
  });
  selected.sort((a, b) => {
    const newer = Date.parse(b.created_at) - Date.parse(a.created_at);
    const tie = (filters.dateOrder === "oldest" ? -newer : newer) || a.id.localeCompare(b.id);
    const difference = filters.sort === "views_desc" ? (b.profile_view_count ?? 0) - (a.profile_view_count ?? 0)
      : filters.sort === "views_asc" ? (a.profile_view_count ?? 0) - (b.profile_view_count ?? 0)
      : filters.sort === "score_desc" ? b.total_score - a.total_score : a.total_score - b.total_score;
    return difference || tie;
  });
  const total = selected.length;
  return {
    rows: selected, total,
    zeroCount: selected.filter(row => row.total_score === 0).length,
    average: total ? selected.reduce((sum, row) => sum + row.total_score, 0) / total : 0,
  };
}
