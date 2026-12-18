import { nameSkeleton } from "./vip/bot-search.ts";
import type { CandidateRankingFilters, CandidateRankingRow } from "./candidate-rankings.ts";

export function candidateRankingRpcParams(filters: CandidateRankingFilters, pageSize = 20, includeStats = true) {
  const withViews = filters.minViews !== null || filters.maxViews !== null || filters.zeroViews || filters.sort.startsWith("views_");
  return {
    ...(withViews ? { p_min_views: filters.minViews, p_max_views: filters.maxViews, p_zero_views: filters.zeroViews } : {}),
    p_q: filters.q,
    p_tokens: nameSkeleton(filters.q).split(" ").filter(Boolean),
    p_region: filters.region || null,
    p_min: filters.min,
    p_max: filters.max,
    p_zero: filters.zero,
    p_from: filters.from ? new Date(`${filters.from}T00:00:00+05:00`).toISOString() : null,
    p_until: filters.to ? new Date(Date.parse(`${filters.to}T00:00:00+05:00`) + 86_400_000).toISOString() : null,
    p_sort: filters.sort,
    p_date_order: filters.dateOrder,
    p_page: filters.page,
    p_page_size: pageSize,
    p_include_stats: includeStats,
  };
}
export type CandidateRankingRpcParams = ReturnType<typeof candidateRankingRpcParams>;
export type RankingRpc = (params: CandidateRankingRpcParams) => PromiseLike<{
  data: unknown; error: { message: string } | null;
}>;

export async function fetchCandidateRankingPage(filters: CandidateRankingFilters, rpc: RankingRpc) {
  const { data, error } = await rpc(candidateRankingRpcParams(filters));
  if (error) throw new Error(error.message);
  const result = data as { rows: CandidateRankingRow[]; total: number; zeroCount: number; average: number; page: number } | null;
  if (!result || !Array.isArray(result.rows) || result.rows.length > 20 || !Number.isFinite(result.total)) {
    throw new Error("Nomzodlar reytingi RPC javobi noto‘g‘ri");
  }
  return result;
}

export async function fetchCandidateRankingChunk(filters: CandidateRankingFilters, page: number, rpc: RankingRpc) {
  const { data, error } = await rpc(candidateRankingRpcParams({ ...filters, page }, 500, false));
  if (error) throw new Error(error.message);
  const result = data as { rows: CandidateRankingRow[] } | null;
  if (!result || !Array.isArray(result.rows) || result.rows.length > 500) throw new Error("Reyting eksporti javobi noto‘g‘ri");
  return result.rows;
}
