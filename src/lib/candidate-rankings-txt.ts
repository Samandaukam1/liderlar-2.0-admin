import type { CandidateRankingExportRow } from "./candidate-ranking-contacts.ts";

/** One candidate per line, preserving UTF-8 names and the database ordering. */
export function formatCandidateRankingLines(rows: CandidateRankingExportRow[], offset = 0) {
  return rows.map((row, index) => `${offset + index + 1}. ${row.full_name.replace(/\s+/gu, " ").trim()} -- ${row.telegramUsername ?? "-"} -- ${Math.round(row.total_score * 100) / 100}`).join("\r\n");
}

export async function candidateRankingTxtStream(load: (page: number) => Promise<CandidateRankingExportRow[]>, signal?: AbortSignal) {
  let batch: CandidateRankingExportRow[] | null = await load(1);
  let page = 1;
  let count = 0;
  let cancelled = false;
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (cancelled || signal?.aborted) { controller.close(); return; }
      try {
        const rows = batch ?? await load(page);
        batch = null;
        if (cancelled) return;
        if (signal?.aborted) { controller.close(); return; }
        if (rows.length) controller.enqueue(encoder.encode(`${formatCandidateRankingLines(rows, count)}\r\n`));
        count += rows.length;
        if (rows.length < 500) controller.close();
        page++;
      } catch (error) { if (!cancelled) controller.error(error); }
    },
    cancel() { cancelled = true; batch = null; },
  });
}
