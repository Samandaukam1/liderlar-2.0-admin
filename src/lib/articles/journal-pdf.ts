import { materializeMedia } from "./media-document.ts";
import fs from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { parseRichText, richTextToPlain, type RichInline, type RichBlock } from "./rich-text.ts";
import { journalDocumentSchema, type JournalDocument } from "./journal-document.ts";

// Compact A4 journal layout: ~2 cm side margins, 22 pt first-line indent.
// Tinos is the bundled, Unicode-capable Times New Roman metric equivalent.
const LEFT = 57, RIGHT = 57, TOP = 756.85, BOTTOM = 66;
const BODY = 11.5, LEADING = 14.5, INDENT = 22;
const MAX_PAGES = 100;
let assets: Promise<Buffer[]> | undefined;
function loadAssets() {
  return assets ??= Promise.all([
    fs.readFile(path.join(process.cwd(), "public/assets/journal/blank-journal-layout.pdf")),
    fs.readFile(path.join(process.cwd(), "public/assets/reports/fonts/tinos-regular.ttf")),
    fs.readFile(path.join(process.cwd(), "public/assets/reports/fonts/tinos-bold.ttf")),
  ]);
}
interface Token { text: string; font: PDFFont; width: number; }

/** Run-in section labels affect PDF layout only; references and non-prose blocks stay separate. */
export function journalBodyBlocks(source: string): RichBlock[] {
  const blocks = parseRichText(source), result: RichBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]!, next = blocks[i + 1];
    const label = block.type === "heading" ? block.children.map(node => node.text).join("") : "";
    const references = /adabiyot|references|bibliograf|литератур/iu.test(label);
    const numbered = next?.type === "paragraph" && /^\s*\d+[.)]\s/.test(next.children.map(node => node.text).join(""));
    if (block.type === "heading" && next?.type === "paragraph" && !references && !numbered) {
      result.push({ type: "paragraph", children: [
        ...block.children.map(node => ({ ...node, bold: true as const })),
        { text: /[.!?:;]$/.test(label) ? " " : ". ", bold: true },
        ...next.children,
      ] });
      i++;
    } else result.push(block);
  }
  return result;
}

/** Server-only caller supplies validated JSON; no database/storage mutation or remote fetch. */
export async function buildJournalPdf(input: JournalDocument, imageBytes: ReadonlyMap<string, Uint8Array> = new Map(), options: { showAuthors?: boolean } = {}): Promise<Uint8Array> {
  const doc = materializeMedia(journalDocumentSchema.parse(input));
  const [templateBytes, regularBytes, boldBytes] = await loadAssets();
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(regularBytes, { subset: false });
  const bold = await pdf.embedFont(boldBytes, { subset: false });
  const [background] = await pdf.embedPdf(templateBytes, [0]);
  const width = background.width, height = background.height, contentWidth = width - LEFT - RIGHT;
  const supported = new Set(regular.getCharacterSet());
  const allText = [doc.title, ...(options.showAuthors === false ? [] : doc.authors.flatMap(person => [person.full_name, ...person.affiliation_lines])), ...(doc.scientific_supervisor ? [doc.scientific_supervisor.full_name, ...doc.scientific_supervisor.affiliation_lines] : []), doc.abstract ?? "", doc.keywords ?? "", richTextToPlain(doc.content_markdown)].join("\n");
  for (const char of allText) {
    if (!/\s/u.test(char) && !supported.has(char.codePointAt(0)!)) throw new Error(`PDF shrifti “${char}” belgisini qo‘llamaydi. JSON’dagi shu belgini tekshiring.`);
  }
  let page: PDFPage, y = TOP;
  function newPage() {
    if (pdf.getPageCount() >= MAX_PAGES) throw new Error("PDF 100 sahifadan oshdi. Maqolani tekshiring.");
    page = pdf.addPage([width, height]); page.drawPage(background, { x: 0, y: 0 });
    // Template page number is painted over; journal artwork/text remain vector-sharp.
    page.drawRectangle({ x: 500, y: 22, width: 76, height: 19, color: rgb(1, 1, 1) });
    page.drawText(`Sahifa ${pdf.getPageCount()}`, { x: 505.5, y: 28, size: 10, font: regular });
    y = TOP;
  }
  function ensure(heightNeeded: number) { if (y - heightNeeded < BOTTOM) newPage(); }
  function tokens(nodes: RichInline[], size: number): Token[] {
    return nodes.flatMap(node => (node.text.match(/\S+|\s+/gu) ?? []).map(text => {
      const font = node.bold ? bold : regular;
      const value = /\s/u.test(text[0]) ? " " : text;
      return { text: value, font, width: font.widthOfTextAtSize(value, size) };
    }));
  }
  function wrap(nodes: RichInline[], size: number, firstIndent: number, boxWidth = contentWidth) {
    const lines: Token[][] = []; let line: Token[] = [], used = 0;
    const available = () => boxWidth - (lines.length === 0 ? firstIndent : 0);
    const flush = () => { while (line.at(-1)?.text === " ") line.pop(); if (line.length) lines.push(line); line = []; used = 0; };
    for (const token of tokens(nodes, size)) {
      if (token.text === " ") { if (line.length) { line.push(token); used += token.width; } continue; }
      if (used + token.width > available() && line.length) flush();
      if (token.width <= available()) { line.push(token); used += token.width; continue; }
      // Very long URLs/words wrap at glyph boundaries, without adding/deleting characters.
      for (const char of token.text) {
        const width = token.font.widthOfTextAtSize(char, size);
        if (used + width > available() && line.length) flush();
        line.push({ text: char, font: token.font, width }); used += width;
      }
    }
    flush(); return lines;
  }
  function paragraph(nodes: RichInline[], options: { size?: number; indent?: number; align?: "left" | "right" | "center" | "justify"; gap?: number; leading?: number; keepNext?: boolean } = {}) {
    const size = options.size ?? BODY, indent = options.indent ?? INDENT, align = options.align ?? "justify";
    const leading = options.leading ?? (size === BODY ? LEADING : size * 1.3);
    const lines = wrap(nodes, size, indent);
    if (!lines.length) return;
    ensure(leading * Math.min(lines.length + (options.keepNext ? 2 : 0), options.keepNext ? 4 : 2));
    lines.forEach((line, index) => {
      ensure(leading);
      // Avoid a solitary last line at the top of a new page when there is room to move two.
      if (lines.length - index === 2 && y - leading * 2 < BOTTOM && index > 0) newPage();
      const offset = index === 0 ? indent : 0;
      const natural = line.reduce((sum, token) => sum + token.width, 0), available = contentWidth - offset;
      const spaces = line.filter(token => token.text === " ").length;
      const extra = align === "justify" && index < lines.length - 1 && spaces ? Math.max(0, available - natural) / spaces : 0;
      let x = LEFT + offset + (align === "right" ? available - natural : align === "center" ? (available - natural) / 2 : 0);
      for (const token of line) {
        if (token.text !== " ") page.drawText(token.text, { x, y, font: token.font, size });
        x += token.width + (token.text === " " ? extra : 0);
      }
      y -= leading;
    });
    y -= options.gap ?? 5;
  }
  function table(block: Extract<RichBlock, { type: "table" }>) {
    // Wide tables continue in column groups rather than shrinking letters beyond readability.
    const groups: number[][] = [];
    if (block.headers.length <= 6) groups.push(block.headers.map((_, i) => i));
    else for (let i = 1; i < block.headers.length; i += 5) groups.push([0, ...block.headers.slice(i, i + 5).map((_, j) => i + j)]);
    for (const columns of groups) {
      const size = columns.length > 4 ? 10 : 11, leading = size * 1.4, pad = 6;
      const weights = columns.map(col => Math.min(32, Math.max(10, ...[block.headers, ...block.rows].map(row => row[col]!.reduce((n, item) => n + item.text.length, 0)))));
      const total = weights.reduce((n, value) => n + value, 0);
      const widths = weights.map(weight => contentWidth * weight / total);
      const rowLines = (row: RichInline[][], header: boolean) => columns.map((col, i) => wrap(row[col]!.map(node => header ? { ...node, bold: true as const } : node), size, 0, widths[i]! - pad * 2));
      const header = rowLines(block.headers, true);
      const headerHeight = Math.max(1, ...header.map(cell => cell.length)) * leading + pad * 2;
      if (headerHeight > 220) throw new Error("Jadval sarlavhasi juda uzun. Ustun nomlarini tekshiring.");
      function drawRow(cells: Token[][][], count: number, isHeader: boolean, stripe: boolean) {
        const height = count * leading + pad * 2; let x = LEFT;
        cells.forEach((lines, col) => {
          page.drawRectangle({ x, y: y - height, width: widths[col]!, height, color: isHeader ? rgb(.92,.97,.99) : stripe ? rgb(.98,.99,1) : rgb(1,1,1), borderWidth: .4, borderColor: rgb(.75,.85,.9) });
          lines.forEach((line, i) => {
            const natural = line.reduce((sum, token) => sum + token.width, 0), available = widths[col]! - pad * 2;
            const align = block.align[columns[col]!];
            let tx = x + pad + (align === "right" ? Math.max(0, available - natural) : align === "center" ? Math.max(0, (available - natural) / 2) : 0);
            for (const token of line) { if (token.text !== " ") page.drawText(token.text, { x: tx, y: y - pad - size - i * leading, size, font: token.font }); tx += token.width; }
          });
          x += widths[col]!;
        });
        y -= height;
      }
      ensure(headerHeight + leading + pad * 2);
      const drawHeader = () => drawRow(header, Math.max(1, ...header.map(cell => cell.length)), true, false);
      drawHeader();
      block.rows.forEach((row, rowIndex) => {
        const cells = rowLines(row, false); const length = Math.max(1, ...cells.map(cell => cell.length)); let offset = 0;
        while (offset < length) {
          let capacity = Math.floor((y - BOTTOM - pad * 2) / leading);
          if (capacity < 1 || (offset === 0 && length <= Math.floor((TOP - BOTTOM - headerHeight - pad * 2) / leading) && capacity < length)) { newPage(); drawHeader(); capacity = Math.floor((y - BOTTOM - pad * 2) / leading); }
          const take = Math.min(length - offset, capacity);
          drawRow(cells.map(cell => cell.slice(offset, offset + take)), take, false, rowIndex % 2 === 1);
          offset += take;
        }
      });
      y -= 12;
    }
  }
  async function figure(block: Extract<RichBlock, { type: "image" }>) {
    const bytes = imageBytes.get(block.url);
    if (!bytes) throw new Error("PDF uchun maqola rasmi yuklanmagan.");
    const png = bytes[0] === 137 && bytes[1] === 80;
    const image = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    const captionLines = wrap([{ text: block.caption }], 11, 0).length;
    if (captionLines > 12) throw new Error("Rasm osti yozuvi juda uzun.");
    const scale = Math.min(contentWidth / image.width, (TOP - BOTTOM - captionLines * 14.3 - 30) / image.height, 470 / image.height);
    const w = image.width * scale, h = image.height * scale;
    ensure(h + captionLines * 14.3 + 24);
    page.drawImage(image, { x: LEFT + (contentWidth - w) / 2, y: y - h, width: w, height: h }); y -= h + 14;
    if (block.caption) paragraph([{ text: block.caption }], { size: 11, indent: 0, align: "center", gap: 12 });
  }
  newPage();
  paragraph([{ text: doc.title, bold: true }], { size: 12, leading: 14.5, indent: 0, align: "center", gap: 13, keepNext: true });
  for (const author of options.showAuthors === false ? [] : doc.authors) {
    for (const line of author.affiliation_lines) paragraph([{ text: line }], { indent: 0, align: "right", gap: 3 });
    paragraph([{ text: author.full_name, bold: true }], { indent: 0, align: "right", gap: 12 });
  }
  if (doc.scientific_supervisor) {
    for (const line of doc.scientific_supervisor.affiliation_lines) paragraph([{ text: line }], { indent: 0, align: "right", gap: 3 });
    paragraph([{ text: `Ilmiy rahbar: ${doc.scientific_supervisor.full_name}`, bold: true }], { indent: 0, align: "right", gap: 12 });
  }
  if (doc.abstract) paragraph([{ text: "Annotatsiya: ", bold: true }, { text: doc.abstract }], { gap: 5 });
  if (doc.keywords) paragraph([{ text: "Kalit so‘zlar: ", bold: true }, { text: doc.keywords }], { gap: 7 });
  let references = false;
  for (const block of journalBodyBlocks(doc.content_markdown)) {
    const text = block.type === "heading" || block.type === "paragraph" ? block.children.map(node => node.text).join("") : "";
    const referenceHeading = /^(?:foydalanilgan\s+adabiyotlar(?:\s+ro[‘’ʻʼ'`]?yxati)?|adabiyotlar(?:\s+ro[‘’ʻʼ'`]?yxati)?|references|bibliography|список\s+литературы)\s*[:.]?$/iu.test(text.trim());
    if (block.type === "heading") references = referenceHeading;
    else if (referenceHeading) references = true;
    if (referenceHeading) {
      y -= 4;
      paragraph(block.type === "paragraph" || block.type === "heading" ? block.children.map(node => ({ ...node, bold: true })) : [], { indent: INDENT, align: "left", keepNext: true, gap: 5 });
      continue;
    }
    if (block.type === "table") table(block);
    else if (block.type === "image") await figure(block);
    else if (block.type === "heading") paragraph(block.children.map(node => ({ ...node, bold: true })), { indent: 0, align: "left", keepNext: true, gap: 5 });
    else if (block.type === "list") for (const item of block.items) paragraph([{ text: "• " }, ...item], { indent: INDENT, align: "left", gap: 2 });
    else if (block.type === "quote") for (const line of block.children.flatMap(node => node.text.split("\n").map(text => ({ ...node, text })))) paragraph([line], { indent: INDENT, align: "left", gap: 2 });
    else paragraph(block.children, references ? { size: 10.5, leading: 13, indent: 0, gap: 5 } : {});
  }
  pdf.setTitle(doc.title); pdf.setAuthor(options.showAuthors === false ? "" : doc.authors.map(author => author.full_name).join(", "));
  pdf.setCreator("Liderlar Online"); pdf.setProducer("Liderlar Online journal PDF");
  return pdf.save();
}
