import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { schema } from "@workspace/db";
import { processImage, sha256 } from "@workspace/images";
import { mediaKey, type Storage } from "@workspace/storage";
import { and, eq } from "drizzle-orm";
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

const assetsDir = (folder: string) => path.join(import.meta.dirname, "..", "..", "..", "assets", folder);

// Imports one file: matched on the SHA-256 of its bytes, variants generated only when the row or a file is missing.
export async function seedMedia(sync: Sync, db: Db, storage: Storage, m: MediaSeed, alt: MediaAlt, locales: string[]): Promise<MediaResult> {
  const bytes = new Uint8Array(await readFile(path.join(assetsDir(m.folder), m.file)));
  const hash = sha256(bytes);
  const [existing] = await db.select().from(schema.media).where(eq(schema.media.sha256, hash));

  let id = existing?.id ?? randomUUID();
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
    row = await sync.row(schema.media, "media", eq(schema.media.sha256, hash), existing ? values : { id, ...values }, { locked: editedInAdmin });
    id = row.id as string;
  } else {
    row = await sync.row(
      schema.media,
      "media",
      eq(schema.media.sha256, hash),
      { originalFilename: m.file, isDecorative: alt.decorative, legacyWpId: m.legacyWpId, legacyUrl: m.legacyUrl },
      { locked: editedInAdmin },
    );
  }

  // Alt text rows: one per locale seeded, none for a decorative image. Alt text edited in the admin stays.
  const altLocked = editedInAdmin(row);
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
