import { Badge } from "@/components/admin/badges";
import { CANDIDATE_REVIEW_STATES, type CandidateReviewState } from "@/lib/candidate-review";

export function RankingReviewState({ state }: { state: CandidateReviewState | null }) {
  if (state === null) return <span className="text-xs text-ink-soft">Holat yuklanmadi</span>;
  return <Badge accent={state === "pending" ? "amber" : "green"} className="whitespace-nowrap text-[10px]">
    {CANDIDATE_REVIEW_STATES.find(([key]) => key === state)?.[1]}
  </Badge>;
}
