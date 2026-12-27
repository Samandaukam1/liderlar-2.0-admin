import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { CERTIFICATE_LAYOUT } from "@/lib/certificates/certificate-layout";

let cachedBackgroundJpeg: Buffer | null = null;

/**
 * Reads the pre-rendered print-quality background. It uses the same 3369px
 * width and JPEG quality 92 as the former on-demand SVG rasterization, but
 * avoids parsing and rasterizing the 49MB source SVG in the certificate
 * request. The in-memory cache avoids disk reads on warm instances.
 */
export async function getCertificateBackgroundJpeg(): Promise<Buffer> {
  if (cachedBackgroundJpeg) return cachedBackgroundJpeg;

  const jpegPath = path.join(process.cwd(), CERTIFICATE_LAYOUT.background.jpegPath);
  cachedBackgroundJpeg = await fs.readFile(jpegPath);
  return cachedBackgroundJpeg;
}
