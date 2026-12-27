import path from "node:path";
import sharp from "sharp";

const source = path.join(process.cwd(), "public/assets/certificates/liderlar-sertifikatlash.svg");
const output = path.join(process.cwd(), "public/assets/certificates/liderlar-sertifikatlash-background.jpg");

await sharp(source, { density: 300 })
  .resize({ width: Math.round(842.25 * 4) })
  .jpeg({ quality: 92 })
  .toFile(output);

const { width, height, size } = await sharp(output).metadata();
console.log(`Certificate background: ${width}x${height}, ${(size ?? 0).toLocaleString()} bytes`);
