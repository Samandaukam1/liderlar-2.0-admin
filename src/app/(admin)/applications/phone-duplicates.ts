/** Compare phone formatting without grouping missing/invalid numbers together. */
export function normalizedReportPhone(value: string | null): string | null {
  const compact = (value ?? "").trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d{7,15}$/.test(compact)) return null;
  const digits = compact.replace(/^\+/, "");
  return digits.length === 9 ? `998${digits}` : digits;
}

export function phoneDuplicateTotals(counts: ReadonlyMap<string, number>) {
  let duplicatePhones = 0;
  let extraApplications = 0;
  for (const count of counts.values()) {
    if (count > 1) {
      duplicatePhones++;
      extraApplications += count - 1;
    }
  }
  return { duplicatePhones, extraApplications };
}
