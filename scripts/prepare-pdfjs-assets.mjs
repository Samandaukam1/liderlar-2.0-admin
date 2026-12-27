import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules/pdfjs-dist");
const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
const target = join(root, "public/vendor/pdfjs", version);
if (!existsSync(join(target, ".ready"))) {
  mkdirSync(target, { recursive: true });
  cpSync(join(source, "build/pdf.worker.min.mjs"), join(target, "pdf.worker.min.mjs"));
  for (const directory of ["cmaps", "standard_fonts", "wasm"]) cpSync(join(source, directory), join(target, directory), { recursive: true });
  cpSync(join(source, "LICENSE"), join(target, "LICENSE"));
  writeFileSync(join(target, ".ready"), version);
}
