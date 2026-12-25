import "server-only";
import { attachCandidateProfileViews } from "./candidate-ranking-views";
import { attachRankingContacts } from "./candidate-ranking-contacts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CandidateRankingFilters } from "./candidate-rankings";
import { candidateRankingRpcParams, fetchCandidateRankingChunk, fetchCandidateRankingPage, type CandidateRankingRpcParams } from "./candidate-rankings-query";

function rankingRpc(params: CandidateRankingRpcParams) {
  return createSupabaseAdminClient().rpc("p_min_views" in params ? "get_candidate_rankings_with_views" : "get_candidate_rankings", params);
}

/** One ranking RPC plus one aggregate lookup for only the displayed page. */
export async function loadCandidateRankings(filters: CandidateRankingFilters) {
  const page = await fetchCandidateRankingPage(filters, rankingRpc);
  if ("p_min_views" in candidateRankingRpcParams(filters)) {
    if (page.rows.some(row => !Number.isSafeInteger(row.profile_view_count) || row.profile_view_count! < 0)) throw new Error("Profil ko‘rishlari javobi noto‘g‘ri");
    return { ...page, rows: page.rows.map(row => ({ ...row, profile_view_count: row.profile_view_count! })), viewCountsUnavailable: false };
  }
  const views = await attachCandidateProfileViews(page.rows, ids => createSupabaseAdminClient()
    .from("candidates").select("id,profile_views(count)").in("id", ids).eq("profile_views.is_counted", true));
  return { ...page, ...views };
}

/** Export uses the same filters/order, with bounded 500-row chunks and no stats. */
export async function loadCandidateRankingsChunk(filters: CandidateRankingFilters, page: number) {
  return fetchCandidateRankingChunk(filters, page, rankingRpc);
}

/** One bulk contact lookup per chunk, never one request per candidate. */
export async function loadCandidateRankingExportChunk(filters: CandidateRankingFilters, page: number) {
  // All counts are nonnegative: this selects the views RPC without excluding
  // candidates or changing the requested score/view ordering.
  const rows = await loadCandidateRankingsChunk({ ...filters, minViews: filters.minViews ?? 0 }, page);
  if (!rows.length) return [];
  if (rows.some(row => !Number.isSafeInteger(row.profile_view_count) || row.profile_view_count! < 0)) throw new Error("Profil ko‘rishlari javobi noto‘g‘ri");
  const { data, error } = await createSupabaseAdminClient().rpc("get_candidate_ranking_contacts", { p_ids: rows.map(row => row.id) });
  if (error) throw new Error(error.message);
  return attachRankingContacts(rows, data ?? []);
}

/** Counts cover the full filtered result, independent of the current page. */
export async function loadCandidateReviewCounts(filters: CandidateRankingFilters) {
  const params = candidateRankingRpcParams(filters);
  const { data, error } = await createSupabaseAdminClient().rpc("get_candidate_review_counts", {
    p_q: filters.q, p_tokens: params.p_tokens, p_min_views: filters.minViews, p_max_views: filters.maxViews,
  });
  if (error || !data || !Number.isSafeInteger(data.pending) || data.pending < 0 || !Number.isSafeInteger(data.reviewing) || data.reviewing < 0) throw new Error("Tekshiruv sonlari yuklanmadi");
  return data as { pending: number; reviewing: number };
}
