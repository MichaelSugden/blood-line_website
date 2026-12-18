import { createHash } from "node:crypto";
import sharp from "sharp";

// Image variants for the media pipeline (stack-decision.md section 5): widths 320 to 1920, never wider than the
// original, each in AVIF and WebP, plus the original format at the largest width. Metadata is stripped.

export const VARIANT_WIDTHS = [320, 640, 960, 1280, 1920] as const;

export type VariantFormat = "avif" | "webp" | "jpeg" | "png";
export type Variant = { width: number; format: VariantFormat; bytes: Uint8Array };

export type ProcessedImage = {
  kind: "image" | "svg";
  mimeType: string;
  ext: string;
  sha256: string;
  width: number | null;
  height: number | null;
  variants: Variant[];
};

const MIME: Record<string, { mime: string; ext: string; fallback: "jpeg" | "png" }> = {
  jpeg: { mime: "image/jpeg", ext: "jpeg", fallback: "jpeg" },
  png: { mime: "image/png", ext: "png", fallback: "png" },
  webp: { mime: "image/webp", ext: "webp", fallback: "jpeg" },
  heif: { mime: "image/avif", ext: "avif", fallback: "jpeg" },
};

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export function variantWidths(original: number): number[] {
  const widths = VARIANT_WIDTHS.filter((w) => w <= original);
  return widths.length ? [...widths] : [original];
}

// Reads the type from the file bytes, not the name.
export async function processImage(bytes: Uint8Array): Promise<ProcessedImage> {
  const hash = sha256(bytes);
  const head = Buffer.from(bytes.subarray(0, 256)).toString("utf8");
  if (/<svg[\s>]/i.test(head) || /^\s*<\?xml[^>]*>\s*<svg/i.test(head)) {
    return { kind: "svg", mimeType: "image/svg+xml", ext: "svg", sha256: hash, width: null, height: null, variants: [] };
  }
  const meta = await sharp(bytes).metadata();
  const type = MIME[meta.format ?? ""];
  if (!type || !meta.width || !meta.height) throw new Error(`unsupported image format: ${meta.format ?? "unknown"}`);
  const fallback = type.fallback === "jpeg" && meta.hasAlpha ? "png" : type.fallback;
  const widths = variantWidths(meta.width);
  const variants: Variant[] = [];
  for (const width of widths) {
    const base = () => sharp(bytes).rotate().resize({ width, withoutEnlargement: true });
    variants.push({ width, format: "avif", bytes: new Uint8Array(await base().avif({ quality: 55 }).toBuffer()) });
    variants.push({ width, format: "webp", bytes: new Uint8Array(await base().webp({ quality: 80 }).toBuffer()) });
  }
  const largest = widths[widths.length - 1]!;
  const fb = sharp(bytes).rotate().resize({ width: largest, withoutEnlargement: true });
  const fbBytes = fallback === "png" ? await fb.png({ compressionLevel: 9 }).toBuffer() : await fb.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  variants.push({ width: largest, format: fallback, bytes: new Uint8Array(fbBytes) });
  return { kind: "image", mimeType: type.mime, ext: type.ext, sha256: hash, width: meta.width, height: meta.height, variants };
}

export * from "./sniff";
export * from "./svg";
