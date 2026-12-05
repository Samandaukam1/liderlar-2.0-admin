import { checkPermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { parseCandidateRankingFilters } from "@/lib/candidate-rankings";
import { loadCandidateRankingExportChunk } from "@/lib/candidate-rankings-data";
import { candidateRankingTxtStream } from "@/lib/candidate-rankings-txt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const ctx = await checkPermission("export.run");
  if (!ctx || !await checkPermission("rankings.view") || !await checkPermission("candidates.view")) {
    return Response.json({ error: "Ruxsat yo‘q" }, { status: 403 });
  }
  try {
    const params = new URL(request.url).searchParams;
    const sp: Record<string, string> = {};
    for (const key of params.keys()) sp[key] = params.get(key)!;
    const filters = parseCandidateRankingFilters(sp);
    let count = 0;
    const stream = await candidateRankingTxtStream(async page => {
      const rows = await loadCandidateRankingExportChunk(filters, page);
      count += rows.length;
      if (rows.length < 500) await logAudit({ actorId: ctx.userId, action: "candidate_rankings.txt_exported", entityType: "candidates", metadata: { count } });
      return rows;
    }, request.signal);
    return new Response(stream, { headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="nomzodlar-reytingi.txt"',
      "Cache-Control": "private, no-store",
    } });
  } catch (error) {
    console.error("Nomzodlar reytingi TXT tayyorlanmadi", error);
    return Response.json({ error: "TXT tayyorlab bo‘lmadi. Qayta urinib ko‘ring." }, { status: 500 });
  }
}
