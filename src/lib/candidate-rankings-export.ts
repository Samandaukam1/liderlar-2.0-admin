import { toCsv } from "./csv.ts";
import type { CandidateRankingRow } from "./candidate-rankings.ts";

const formatDate = new Intl.DateTimeFormat("uz-UZ", { timeZone: "Asia/Tashkent", dateStyle: "short", timeStyle: "short" });
function csvRows(rows: CandidateRankingRow[]) {
  return toCsv(rows.map(row => [row.full_name, row.slug, row.position, row.total_score, row.regions?.name, row.current_location,
    "Nashr etilgan", formatDate.format(new Date(row.created_at))]));
}

/** Backpressure keeps at most one chunk in memory; the first fetch can fail before HTTP 200. */
export async function candidateRankingCsvStream(load: (page: number) => Promise<CandidateRankingRow[]>, signal?: AbortSignal) {
  const first = await load(1);
  let nextPage = 2;
  let remaining = first.length === 500;
  let firstChunk: CandidateRankingRow[] | null = first;
  let cancelled = false;
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (cancelled || signal?.aborted) { controller.close(); return; }
      try {
        if (firstChunk) {
          const header = toCsv([["Nomzod", "Slug", "Umumiy o‘rin", "Jami ball", "Hudud", "Manzil", "Holati", "Qo‘shilgan sana"]]);
          controller.enqueue(encoder.encode(`\uFEFF${header}\r\n${csvRows(firstChunk)}${firstChunk.length ? "\r\n" : ""}`));
          firstChunk = null;
          if (!remaining) controller.close();
          return;
        }
        const rows = await load(nextPage++);
        if (cancelled) return;
        if (signal?.aborted) { controller.close(); return; }
        if (rows.length) controller.enqueue(encoder.encode(`${csvRows(rows)}\r\n`));
        remaining = rows.length === 500;
        if (!remaining) controller.close();
      } catch (error) {
        if (!cancelled) controller.error(error);
      }
    },
    cancel() { cancelled = true; firstChunk = null; },
  });
}
