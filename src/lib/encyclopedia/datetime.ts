import { formatTashkent } from "../tashkent-day.ts";

/** ISO -> `<input type="datetime-local">` qiymati, Toshkent vaqtida. */
export function toDateTimeInput(value: string | null | undefined): string {
  const match = formatTashkent(value).match(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}T${match[4]}` : "";
}
