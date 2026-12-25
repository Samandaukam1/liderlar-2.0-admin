"use server";
import { parseCandidateRankingFilters } from "@/lib/candidate-rankings";
import { candidateRankingRpcParams } from "@/lib/candidate-rankings-query";
import { rankingTelegramUsername } from "@/lib/candidate-ranking-contacts";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";

/** Read only: opening a preview never changes the review queue. */
export async function getCandidateReviewBatch(query: string) {
  await requirePermission("rankings.view");
  await requirePermission("candidates.view");
  await requirePermission("export.run");
  await requirePermission("candidates.edit");
  try {
    const params = new URLSearchParams(query);
    const filters = parseCandidateRankingFilters(Object.fromEntries(params));
    const rpc = candidateRankingRpcParams(filters);
    const db = createSupabaseAdminClient();
    const { data, error } = await db.rpc("get_candidate_review_batch", { p_q: filters.q, p_tokens: rpc.p_tokens, p_min_views: filters.minViews, p_max_views: filters.maxViews });
    const parsed = z.array(z.object({ id: z.string().uuid(), full_name: z.string(), profile_view_count: z.number().int().nonnegative() })).max(50).safeParse(data);
    if (error || !parsed.success) return { ok: false as const, error: "Ro‘yxat yuklanmadi. Yangi migrationlarni tekshiring." };
    const rows = parsed.data;
    if (!rows.length) return { ok: true as const, ids: [] as string[], text: "" };
    const contacts = await db.rpc("get_candidate_ranking_contacts", { p_ids: rows.map(row => row.id) });
    if (contacts.error) return { ok: false as const, error: "Kontaktlar yuklanmadi." };
    const usernames = new Map<string, string | null>((contacts.data ?? []).map((row: { candidate_id: string; telegram_username: string | null }) => [row.candidate_id, rankingTelegramUsername(row.telegram_username)]));
    return { ok: true as const, ids: rows.map(row => row.id), text: rows.map((row, index) => `${index + 1}. ${row.full_name.replace(/\s+/gu, " ").trim()} -- ${usernames.get(row.id) ?? "-"} -- ${row.profile_view_count}`).join("\r\n") };
  } catch { return { ok: false as const, error: "Ro‘yxatni yuklab bo‘lmadi. Qayta urinib ko‘ring." }; }
}

/** Called only after clipboard success, with the exact preview IDs. */
export async function markCandidateReviewBatch(ids: string[]) {
  const ctx = await requirePermission("candidates.edit");
  await requirePermission("rankings.view");
  await requirePermission("export.run");
  const parsed = z.array(z.string().uuid()).min(1).max(50).refine(values => new Set(values).size === values.length).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Ro‘yxat noto‘g‘ri." };
  try {
    const db = createSupabaseAdminClient();
    const candidates = await db.from("candidates").select("id").in("id", ids).eq("status", "published").is("deleted_at", null);
    if (candidates.error || candidates.data?.length !== ids.length) return { ok: false, error: "Ro‘yxatdagi nomzod o‘zgargan. Ro‘yxatni yangilang." };
    const updatedAt = new Date().toISOString();
    const { error } = await db.from("candidate_ranking_reviews").upsert(ids.map(candidate_id => ({ candidate_id, state: "reviewing", updated_by: ctx.userId, updated_at: updatedAt })), { onConflict: "candidate_id" });
    if (error) return { ok: false, error: "Matn nusxalandi, lekin holatlar saqlanmadi. Qayta urinib ko‘ring." };
    await logAudit({ actorId: ctx.userId, action: "candidate.review_batch_copied", entityType: "candidates", metadata: { ids, count: ids.length } });
    revalidatePath("/candidate-rankings");
    return { ok: true };
  } catch { return { ok: false, error: "Matn nusxalandi, lekin holatlar saqlanmadi. Qayta urinib ko‘ring." }; }
}
