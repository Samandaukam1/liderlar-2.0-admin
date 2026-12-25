export const CANDIDATE_REVIEW_STATES = [
  ["pending", "Ko‘rib chiqilishi kerak"],
  ["reviewing", "Ko‘rilmoqda"],
] as const;
export type CandidateReviewState = typeof CANDIDATE_REVIEW_STATES[number][0];
export function isCandidateReviewState(value: unknown): value is CandidateReviewState {
  return value === "pending" || value === "reviewing";
}
