export interface ProfileViewsResult { data: unknown; error: { message: string } | null; }
export type WithProfileViews<T> = T & { profile_view_count: number | null };

/** Fetch counts for the displayed page only, preserving ranking order and scores. */
export async function attachCandidateProfileViews<T extends { id: string }>(
  rows: T[], load: (ids: string[]) => PromiseLike<ProfileViewsResult>,
): Promise<{ rows: WithProfileViews<T>[]; viewCountsUnavailable: boolean }> {
  if (!rows.length) return { rows: [], viewCountsUnavailable: false };
  try {
    const { data, error } = await load([...new Set(rows.map(row => row.id))]);
    if (error || !Array.isArray(data)) throw new Error("Profile view counts unavailable");
    const counts = new Map<string, number>();
    for (const item of data) {
      if (!item || typeof item.id !== "string" || !Array.isArray(item.profile_views) || item.profile_views.length !== 1) continue;
      const count = item.profile_views[0]?.count;
      if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) counts.set(item.id, count);
    }
    const enriched = rows.map(row => ({ ...row, profile_view_count: counts.get(row.id) ?? null }));
    return { rows: enriched, viewCountsUnavailable: enriched.some(row => row.profile_view_count === null) };
  } catch {
    // Missing counts are unknown, never a fabricated zero; the ranking itself remains usable.
    return { rows: rows.map(row => ({ ...row, profile_view_count: null })), viewCountsUnavailable: true };
  }
}
