// Writes the fixed design images of the public site (V2 decoration, logo, favicon) into artifacts/site/public/design/.
// Usage: tsx src/design-assets.ts (run again only when a source file in assets/media/ changes; the output is committed)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { findRepoRoot } from "@workspace/db";
import sharp from "sharp";

const root = findRepoRoot() ?? path.resolve(import.meta.dirname, "../..");
const src = (f: string) => path.join(root, "assets/media", f);
const out = path.join(root, "artifacts/site/public/design");

type Job = { from: string; to: string; width: number; format: "webp" | "png"; quality?: number };

const JOBS: Job[] = [
  { from: "2026_01_Logo2-Medium-e1770041103425.png", to: "logo.png", width: 564, format: "png" },
  { from: "2026_01_Favicon.png", to: "favicon-192.png", width: 192, format: "png" },
  { from: "2026_01_Favicon.png", to: "favicon-32.png", width: 32, format: "png" },
  { from: "2026_01_agency-block-img-Large.jpeg", to: "glow.webp", width: 635, format: "webp", quality: 70 },
  { from: "2026_02_gen-hero-image-about-Large-e1771327625615.jpeg", to: "numbers.webp", width: 640, format: "webp", quality: 60 },
  { from: "2026_02_96f7f97c839d838bacdf72700161bd2444bc5461.png", to: "statement.webp", width: 1351, format: "webp", quality: 72 },
];

await mkdir(out, { recursive: true });
for (const job of JOBS) {
  const img = sharp(await readFile(src(job.from))).resize({ width: job.width, withoutEnlargement: true });
  const bytes = job.format === "webp" ? await img.webp({ quality: job.quality ?? 75 }).toBuffer() : await img.png({ compressionLevel: 9 }).toBuffer();
  const meta = await sharp(bytes).metadata();
  await writeFile(path.join(out, job.to), bytes);
  console.log(`${job.to} | ${meta.width}x${meta.height} | ${bytes.length} bytes | from ${job.from}`);
}
