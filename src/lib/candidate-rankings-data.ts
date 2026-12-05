import "server-only";
import { attachRankingContacts } from "./candidate-ranking-contacts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CandidateRankingFilters } from "./candidate-rankings";
import { fetchCandidateRankingChunk, fetchCandidateRankingPage, type CandidateRankingRpcParams } from "./candidate-rankings-query";

function rankingRpc(params: CandidateRankingRpcParams) {
  return createSupabaseAdminClient().rpc("get_candidate_rankings", params);
}

/** One database RPC returns just 20 cards and filtered SQL aggregates. */
export async function loadCandidateRankings(filters: CandidateRankingFilters) {
  return fetchCandidateRankingPage(filters, rankingRpc);
}

/** Export uses the same filters/order, with bounded 500-row chunks and no stats. */
export async function loadCandidateRankingsChunk(filters: CandidateRankingFilters, page: number) {
  return fetchCandidateRankingChunk(filters, page, rankingRpc);
}

/** One bulk contact lookup per chunk, never one request per candidate. */
export async function loadCandidateRankingExportChunk(filters: CandidateRankingFilters, page: number) {
  const rows = await loadCandidateRankingsChunk(filters, page);
  if (!rows.length) return [];
  const { data, error } = await createSupabaseAdminClient().rpc("get_candidate_ranking_contacts", { p_ids: rows.map(row => row.id) });
  if (error) throw new Error(error.message);
  return attachRankingContacts(rows, data ?? []);
}
