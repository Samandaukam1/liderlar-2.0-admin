export const PDF_EVIDENCE_MAX_PAGES = 10;
const MAX_SIDE = 16000;
const MAX_PIXELS = 12_000_000;

/** Bound browser canvas memory while retaining every PDF page in order. */
export function evidenceImageLayout(pages: { width: number; height: number }[]) {
  if (!pages.length || pages.length > PDF_EVIDENCE_MAX_PAGES) throw new Error("PDF 1–10 sahifadan iborat bo‘lishi kerak.");
  if (pages.some(page => !Number.isFinite(page.width) || !Number.isFinite(page.height) || page.width <= 0 || page.height <= 0)) throw new Error("PDF sahifasi o‘lchami noto‘g‘ri.");
  const width = Math.max(...pages.map(page => page.width));
  const height = pages.reduce((sum, page) => sum + page.height, 0);
  const scale = Math.min(2, 1600 / width, MAX_SIDE / height, Math.sqrt(MAX_PIXELS / (width * height)));
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("PDF o‘lchami juda katta.");
  const sizes = pages.map(page => ({ width: Math.max(1, Math.floor(page.width * scale)), height: Math.max(1, Math.floor(page.height * scale)) }));
  return { scale, width: Math.max(...sizes.map(page => page.width)), height: sizes.reduce((sum, page) => sum + page.height, 0), pages: sizes };
}
