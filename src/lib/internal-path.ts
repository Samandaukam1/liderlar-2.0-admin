/**
 * Kirishdan keyingi manzil faqat shu saytning ichki yo'li. SOF modul.
 *
 * Teskari chiziq va boshqaruv belgilari ham rad etiladi: brauzer `/\t/sayt`
 * dagi tabni olib tashlab, uni `//sayt` — ya'ni begona manzil deb o'qiydi.
 */
export function internalPath(value: unknown): string | null {
  return typeof value === "string" && /^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/.test(value) ? value : null;
}
