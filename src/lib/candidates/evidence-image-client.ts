import { EVIDENCE_TYPE_ERROR, validEvidenceMeta, matchesEvidenceBytes } from "@/lib/profile-editor/evidence-rules";
import { evidenceImageLayout, PDF_EVIDENCE_MAX_PAGES } from "./evidence-image-layout";

/** PDF.js is loaded only after the admin selects a PDF, never during SSR. */
export async function prepareEvidenceImage(file: File, progress: (label: string) => void = () => {}) {
  if (!validEvidenceMeta(file.type, file.size) || !matchesEvidenceBytes(new Uint8Array(await file.slice(0, 16).arrayBuffer()), file.type)) throw new Error(EVIDENCE_TYPE_ERROR);
  if (file.type !== "application/pdf") return file;
  progress("PDF rasmga aylantirilmoqda…");
  const pdfjs = await import("pdfjs-dist");
  const assets = `/vendor/pdfjs/${pdfjs.version}/`;
  pdfjs.GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, enableXfa: false, stopAtErrors: true });
  const canvas = document.createElement("canvas");
  try {
    const pdf = await task.promise;
    if (pdf.numPages > PDF_EVIDENCE_MAX_PAGES) throw new Error("PDF 10 sahifadan oshmasligi kerak. Kerakli sahifalarni alohida yuklang.");
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) pages.push(await pdf.getPage(number));
    const layout = evidenceImageLayout(pages.map(page => page.getViewport({ scale: 1 })));
    canvas.width = layout.width; canvas.height = layout.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Brauzerda rasm yaratib bo‘lmadi.");
    context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
    let top = 0;
    for (let index = 0; index < pages.length; index++) {
      progress(`PDF sahifasi: ${index + 1}/${pages.length}`);
      const pageCanvas = document.createElement("canvas");
      const size = layout.pages[index];
      pageCanvas.width = size.width; pageCanvas.height = size.height;
      try {
        await pages[index].render({ canvas: pageCanvas, viewport: pages[index].getViewport({ scale: layout.scale }), background: "white" }).promise;
        context.drawImage(pageCanvas, Math.floor((canvas.width - size.width) / 2), top);
        top += size.height;
      } finally { pageCanvas.width = 0; pageCanvas.height = 0; }
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("PDFdan rasm yaratib bo‘lmadi.")), "image/webp", 0.92));
    if (!validEvidenceMeta(blob.type, blob.size)) throw new Error("Tayyor rasm 10 MB dan oshdi. PDF sahifalarini alohida yuklang.");
    return new File([blob], `${file.name.replace(/\.pdf$/i, "")}.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type, lastModified: Date.now() });
  } catch (cause) {
    if (cause instanceof Error && cause.name === "PasswordException") throw new Error("PDF parol bilan himoyalangan. Parolsiz PDF yuklang.");
    throw cause;
  } finally {
    canvas.width = 0; canvas.height = 0;
    await task.destroy();
  }
}
