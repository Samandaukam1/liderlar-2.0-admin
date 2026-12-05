import type { CandidateRankingRow } from "./candidate-rankings.ts";

export interface CandidateRankingExportRow extends CandidateRankingRow {
  telegramUsername: string | null;
}
export function rankingTelegramUsername(value: string | null): string | null {
  const text = (value ?? "").trim();
  const link = /^(?:https?:\/\/)?t\.me\/([a-z0-9_]+)\/?$/i.exec(text);
  const username = link?.[1] ?? text.replace(/^@/, "");
  return /^[a-z][a-z0-9_]{4,31}$/i.test(username) ? `@${username}` : null;
}
export function attachRankingContacts(rows: CandidateRankingRow[], contacts: { candidate_id: string; telegram_username: string | null }[]): CandidateRankingExportRow[] {
  const byId = new Map(contacts.map(row => [row.candidate_id, rankingTelegramUsername(row.telegram_username)]));
  return rows.map(row => ({ ...row, telegramUsername: byId.get(row.id) ?? null }));
}
