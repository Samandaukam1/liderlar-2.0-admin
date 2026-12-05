type Contact = {
  full_name: string;
  phone: string | null;
  telegram: string | null;
  promo_code?: string | null;
};

function phoneNumber(value: string | null): string | null {
  const compact = (value ?? "").trim().replace(/[\s().-]/g, "");
  return /^\+?\d{7,15}$/.test(compact) ? compact : null;
}

export function telegramUsername(value: string | null): string | null {
  const raw = (value ?? "").trim();
  if (phoneNumber(raw)) return null;
  const link = /^(?:https?:\/\/)?t\.me\/([a-z0-9_]+)\/?$/i.exec(raw);
  const username = link?.[1] ?? raw.replace(/^@/, "");
  return /^[a-z][a-z0-9_]{4,31}$/i.test(username) ? `@${username}` : null;
}

/** Username bor kontaktlar oldingi ro‘yxat va joriy paket ichida bir marta chiqadi. */
export function uniqueApplicationUsernames<T extends Contact>(rows: T[], previous: Iterable<string | null> = []): T[] {
  const seen = new Set<string>();
  for (const value of previous) {
    const username = telegramUsername(value);
    if (username) seen.add(username.toLowerCase());
  }
  return rows.filter((row) => {
    const username = telegramUsername(row.telegram)?.toLowerCase();
    if (!username) return true;
    if (seen.has(username)) return false;
    seen.add(username);
    return true;
  });
}

type ExportCounts = { usernameCount: number; phoneCount: number };

/** Kelish tartibidagi arizalarni ikkita ro‘yxatga ajratib, har birining sanog‘ini davom ettiradi. */
export function formatNewApplications(rows: Contact[], previous: ExportCounts, showPromoCode = false, duplicateCount = 0) {
  const usernames: string[] = [];
  const phoneContacts: string[] = [];

  for (const row of rows) {
    const username = telegramUsername(row.telegram);
    const promo = showPromoCode ? ` — Promo kod: ${(row.promo_code ?? "").trim().replace(/\s+/g, " ") || "yo‘q"}` : "";
    if (username) {
      usernames.push(`${previous.usernameCount + usernames.length + 1}. ${username}${promo}`);
      continue;
    }

    const name = row.full_name.trim().replace(/\s+/g, " ");
    const phone = phoneNumber(row.phone) ?? phoneNumber(row.telegram) ?? "telefon ko‘rsatilmagan";
    phoneContacts.push(`${previous.phoneCount + phoneContacts.length + 1}. ${name} — ${phone}${promo}`);
  }

  return {
    text: [
      "Telegram username bor",
      ...usernames,
      "",
      "Telegram username yo‘q",
      ...phoneContacts,
      "",
      `+${usernames.length} ta username`,
      `+${phoneContacts.length} ta telefon raqam`,
      ...(duplicateCount > 0 ? [`+${duplicateCount} ta takror`] : []),
      "",
    ].join("\n"),
    usernameCount: previous.usernameCount + usernames.length,
    phoneCount: previous.phoneCount + phoneContacts.length,
  };
}

/** Uses the export's username identity rule; contacts without usernames stay separate. */
export function applicationUsernameTotals(counts: ReadonlyMap<string, number>) {
  const withUsername = counts.size;
  const duplicates = [...counts.values()].reduce((sum, count) => sum + count - 1, 0);
  return { withUsername, duplicates };
}
