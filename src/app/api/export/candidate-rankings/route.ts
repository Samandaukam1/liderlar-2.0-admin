import { checkPermission } from "@/lib/auth";
import { parseCandidateRankingFilters } from "@/lib/candidate-rankings";
import { loadCandidateRankingsChunk } from "@/lib/candidate-rankings-data";
import { candidateRankingCsvStream } from "@/lib/candidate-rankings-export";

export async function GET(request: Request) {
  if (!await checkPermission("export.run") || !await checkPermission("rankings.view") || !await checkPermission("candidates.view")) {
    return Response.json({ error: "Ruxsat yo‘q" }, { status: 403 });
  }
  try {
    const params = new URL(request.url).searchParams;
    const sp: Record<string, string> = {};
    for (const key of params.keys()) sp[key] = params.get(key)!;
    const filters = parseCandidateRankingFilters(sp);
    const stream = await candidateRankingCsvStream(page => loadCandidateRankingsChunk(filters, page), request.signal);
    return new Response(stream, { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="nomzodlar-reytingi.csv"',
      "Cache-Control": "private, no-store",
    } });
  } catch (error) {
    console.error("Nomzodlar reytingi eksporti tayyorlanmadi", error);
    return Response.json({ error: "Eksportni tayyorlab bo‘lmadi" }, { status: 500 });
  }
}
