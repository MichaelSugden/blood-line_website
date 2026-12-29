import { readFile } from "node:fs/promises";
import path from "node:path";
import { schema } from "@workspace/db";
import { processImage, sha256 } from "@workspace/images";
import { mediaKey, type Storage } from "@workspace/storage";
import { and, eq, or } from "drizzle-orm";
import { assetsDir } from "./paths";
import { type Db, editedInAdmin, type Sync } from "./sync";

export type MediaSeed = {
  file: string;
  folder: "media" | "logos";
  legacyWpId: number | null;
  legacyUrl: string | null;
};

// Alt text per locale, or decorative (no translation rows, empty alt by design).
export type MediaAlt = { decorative: true } | { decorative: false; alt: Record<string, string>; caption?: Record<string, string | null> };

export type MediaResult = { id: string; file: string; bytes: number; stored: number; restored: number };

// Media id made from the file's hash, so a run that stopped half way writes the same storage keys when it is repeated.
export function fixedMediaId(hash: string): string {
  const h = `${hash.slice(0, 12)}8${hash.slice(13, 16)}a${hash.slice(17, 32)}`;
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

// A file uploaded, replaced or described in the admin is not the seed's to change.
const adminOwned = (row: Record<string, unknown>) => editedInAdmin(row) || Boolean(row.createdBy);

// Imports one file: matched on the SHA-256 of its bytes, variants generated only when the row or a file is missing.
export async function seedMedia(sync: Sync, db: Db, storage: Storage, m: MediaSeed, alt: MediaAlt, locales: string[]): Promise<MediaResult> {
  const bytes = new Uint8Array(await readFile(path.join(assetsDir(m.folder), m.file)));
  const hash = sha256(bytes);
  const newId = fixedMediaId(hash);
  const known = [eq(schema.media.sha256, hash), eq(schema.media.id, newId), ...(m.legacyWpId ? [eq(schema.media.legacyWpId, m.legacyWpId)] : [])];
  const found = await db.select().from(schema.media).where(or(...known));
  // A row whose file was replaced in the admin keeps the new file.
  const replaced = found.find((r) => r.sha256 !== hash && adminOwned(r));
  if (replaced) {
    sync.count("media", "kept");
    sync.count("media_translations", "kept", locales.length);
    return { id: replaced.id, file: m.file, bytes: replaced.bytes, stored: replaced.bytes, restored: 0 };
  }
  const existing = found.find((r) => r.sha256 === hash);

  let id = existing?.id ?? newId;
  let restored = 0;
  let row: Record<string, unknown> | undefined = existing;
  const keysOf = (r: NonNullable<typeof existing>) => [r.storageKey, ...r.variants.map((v) => v.key)];
  const missing = existing ? (await Promise.all(keysOf(existing).map((k) => storage.exists(k)))).some((ok) => !ok) : true;

  if (!existing || missing) {
    const img = await processImage(bytes);
    const storageKey = mediaKey(storage.env, id, hash, "original", img.ext);
    await storage.put(storageKey, bytes);
    const variants = [];
    for (const v of img.variants) {
      const key = mediaKey(storage.env, id, hash, v.width, v.format);
      await storage.put(key, v.bytes);
      variants.push({ width: v.width, format: v.format, key, bytes: v.bytes.byteLength });
    }
    if (existing) restored = variants.length + 1;
    const values = {
      kind: img.kind,
      originalFilename: m.file,
      mimeType: img.mimeType,
      sha256: hash,
      width: img.width,
      height: img.height,
      bytes: bytes.byteLength,
      storageKey,
      variants,
      isDecorative: alt.decorative,
      legacyWpId: m.legacyWpId,
      legacyUrl: m.legacyUrl,
    };
    row = await sync.row(schema.media, "media", eq(schema.media.sha256, hash), existing ? values : { id, ...values }, { locked: adminOwned });
    id = row.id as string;
  } else {
    row = await sync.row(
      schema.media,
      "media",
      eq(schema.media.sha256, hash),
      { originalFilename: m.file, isDecorative: alt.decorative, legacyWpId: m.legacyWpId, legacyUrl: m.legacyUrl },
      { locked: adminOwned },
    );
  }

  // Alt text rows: one per locale seeded, none for a decorative image. Alt text edited in the admin stays.
  const altLocked = adminOwned(row);
  if (altLocked) sync.count("media_translations", "kept", locales.length);
  for (const locale of locales) {
    if (altLocked) break;
    const where = and(eq(schema.mediaTranslations.mediaId, id), eq(schema.mediaTranslations.locale, locale as "en"));
    if (alt.decorative) {
      const gone = await db.delete(schema.mediaTranslations).where(where).returning();
      if (gone.length) sync.count("media_translations", "deleted", gone.length);
      continue;
    }
    const text = alt.alt[locale];
    if (!text) throw new Error(`${m.file}: no ${locale} alt text`);
    await sync.row(schema.mediaTranslations, "media_translations", where, {
      mediaId: id,
      locale,
      alt: text,
      caption: alt.caption?.[locale] ?? null,
    });
  }
  const stored = ((row?.variants ?? []) as { bytes: number }[]).reduce((n, v) => n + v.bytes, bytes.byteLength);
  return { id, file: m.file, bytes: bytes.byteLength, stored, restored };
}
