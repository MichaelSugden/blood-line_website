import { randomUUID } from "node:crypto";
import { MEDIA_MAX_BYTES, mediaListQuery, mediaUpdateBody, replaceFields, uploadFields } from "@workspace/api-zod";
import { type Database, schema } from "@workspace/db";
import type { MediaVariant } from "@workspace/db/schema";
import { processImage, sanitizeSvg, sha256, sniffUpload, SvgRejectedError } from "@workspace/images";
import { mediaKey } from "@workspace/storage";
import busboy from "busboy";
import { and, asc, count, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import type { Request } from "express";
import { audit } from "../audit";
import { bumpContentVersion } from "./content";
import type { ApiDeps } from "../deps";
import { ApiError, handle, idParam, notFound, parse } from "../http";
import type { AddRoute } from "../routes";

type Db = Pick<Database, "select" | "insert" | "update" | "delete" | "execute">;

// Media upload and library (api-design.md 5.2, stack-decision.md section 5).

type Upload = { bytes: Uint8Array; filename: string; fields: Record<string, string> };

// Reads one multipart file and its text fields, stopping at the size limit (413) without buffering the rest.
function readUpload(req: Request): Promise<Upload> {
  return new Promise((resolve, reject) => {
    let bb: busboy.Busboy;
    try {
      bb = busboy({ headers: req.headers, limits: { fileSize: MEDIA_MAX_BYTES, files: 1, fields: 10, fieldSize: 4096, parts: 12 } });
    } catch {
      reject(new ApiError(400, "malformed", "the upload is not a multipart form"));
      return;
    }
    const fields: Record<string, string> = {};
    const chunks: Buffer[] = [];
    let filename = "";
    let files = 0;
    let failed: ApiError | null = null;
    const fail = (e: ApiError) => {
      if (!failed) failed = e;
    };
    bb.on("field", (name, value, info) => {
      if (info.valueTruncated) fail(new ApiError(413, "too_large", `the field ${name} is too long`));
      fields[name] = value;
    });
    bb.on("file", (name, stream, info) => {
      files++;
      if (name !== "file") fail(new ApiError(400, "validation_failed", "the file field must be named file", { [name]: "unknown" }));
      filename = info.filename ?? "";
      stream.on("data", (c: Buffer) => {
        if (!failed) chunks.push(c);
      });
      stream.on("limit", () => fail(new ApiError(413, "too_large", `the file is larger than ${MEDIA_MAX_BYTES / 1024 / 1024} MB`)));
    });
    bb.on("partsLimit", () => fail(new ApiError(400, "malformed", "too many parts")));
    bb.on("filesLimit", () => fail(new ApiError(400, "malformed", "one file per upload")));
    bb.on("fieldsLimit", () => fail(new ApiError(400, "malformed", "too many fields")));
    bb.on("error", () => reject(new ApiError(400, "malformed", "the upload could not be read")));
    bb.on("close", () => {
      if (failed) return reject(failed);
      if (!files) return reject(new ApiError(400, "validation_failed", "no file in the upload", { file: "required" }));
      resolve({ bytes: new Uint8Array(Buffer.concat(chunks)), filename, fields });
    });
    req.pipe(bb);
  });
}

const cleanName = (s: string) =>
  s
    .replace(/[\x00-\x1f\x7f/\\]/g, "")
    .trim()
    .slice(0, 200) || "upload";

// Every foreign key that points at media, read from the database so a new column is never missed (except the alt rows),
// with the first primary key column of its table as the owner of a reference.
let refColumns: Promise<{ table: string; column: string; owner: string }[]> | undefined;
function mediaRefColumns(db: Db) {
  refColumns ??= (async () => {
    const fks = await db.execute<{ table_name: string; column_name: string }>(sql`
      select kcu.table_name, kcu.column_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public' and ccu.table_name = 'media' and kcu.table_name <> 'media_translations'
      order by 1, 2`);
    const pks = await db.execute<{ table_name: string; column_name: string; pos: number }>(sql`
      select kcu.table_name, kcu.column_name, kcu.ordinal_position as pos
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      where tc.constraint_type = 'PRIMARY KEY' and tc.table_schema = 'public'
      order by 1, 3`);
    return fks.rows.map((f) => {
      const owner = pks.rows.find((p) => p.table_name === f.table_name && p.column_name !== f.column_name)?.column_name;
      if (!owner) throw new Error(`no owner column for ${f.table_name}.${f.column_name}`);
      return { table: f.table_name, column: f.column_name, owner };
    });
  })();
  return refColumns;
}

// Records that use each media id: { table, column, id of the owning row }.
export async function mediaUsage(db: Db, ids: string[]): Promise<Map<string, { table: string; column: string; rowId: string }[]>> {
  const out = new Map<string, { table: string; column: string; rowId: string }[]>();
  if (!ids.length) return out;
  const idList = sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
  for (const { table, column, owner } of await mediaRefColumns(db)) {
    const r = await db.execute<{ media: string; owner: string }>(
      sql`select ${sql.identifier(column)}::text as media, ${sql.identifier(owner)}::text as owner from ${sql.identifier(table)} where ${sql.identifier(column)} in (${idList})`,
    );
    for (const row of r.rows) out.set(row.media, [...(out.get(row.media) ?? []), { table, column, rowId: row.owner }]);
  }
  return out;
}

async function mediaView(db: Db, id: string, withUsage: boolean) {
  const [m] = await db.select().from(schema.media).where(eq(schema.media.id, id));
  if (!m) return null;
  const trs = await db.select().from(schema.mediaTranslations).where(eq(schema.mediaTranslations.mediaId, id));
  const alt = (l: string) => trs.find((t) => t.locale === l);
  const thumb = m.variants.filter((v) => v.format === "webp").sort((a, b) => a.width - b.width)[0];
  return {
    id: m.id,
    version: m.version,
    kind: m.kind,
    originalFilename: m.originalFilename,
    mimeType: m.mimeType,
    sha256: m.sha256,
    width: m.width,
    height: m.height,
    bytes: m.bytes,
    url: `/media/${m.storageKey}`,
    thumbnailUrl: `/media/${thumb?.key ?? m.storageKey}`,
    variants: m.variants.map((v) => ({ ...v, url: `/media/${v.key}` })),
    isDecorative: m.isDecorative,
    focalX: m.focalX,
    focalY: m.focalY,
    altEn: alt("en")?.alt ?? null,
    altNl: alt("nl")?.alt ?? null,
    captionEn: alt("en")?.caption ?? null,
    captionNl: alt("nl")?.caption ?? null,
    createdAt: m.createdAt.toISOString(),
    ...(withUsage ? { usedBy: (await mediaUsage(db, [id])).get(id) ?? [] } : {}),
  };
}

async function writeAlts(db: Db, id: string, alts: { en: string | null; nl: string | null }, captions: { en: string | null; nl: string | null }, decorative: boolean) {
  for (const l of ["en", "nl"] as const) {
    const alt = alts[l]?.trim() ?? "";
    const where = and(eq(schema.mediaTranslations.mediaId, id), eq(schema.mediaTranslations.locale, l));
    if (decorative || !alt) {
      await db.delete(schema.mediaTranslations).where(where);
      continue;
    }
    const caption = captions[l]?.trim() || null;
    const up = await db.update(schema.mediaTranslations).set({ alt, caption }).where(where).returning();
    if (!up.length) await db.insert(schema.mediaTranslations).values({ mediaId: id, locale: l, alt, caption });
  }
}

type FileValues = { kind: "image" | "svg"; mimeType: string; width: number | null; height: number | null; storageKey: string; variants: MediaVariant[] };

// Storage objects and row values for an accepted file: the sanitised SVG, or the original plus raster variants.
async function prepareFile(deps: ApiDeps, id: string, hash: string, type: NonNullable<ReturnType<typeof sniffUpload>>, bytes: Uint8Array) {
  const { storage } = deps;
  let stored: { key: string; bytes: Uint8Array }[];
  let values: FileValues;
  if (type === "svg") {
    let clean;
    try {
      clean = sanitizeSvg(bytes);
    } catch (error) {
      if (error instanceof SvgRejectedError) throw new ApiError(415, "unsupported_media_type", `the SVG was refused: ${error.message}`);
      throw error;
    }
    if (clean.removed.length) deps.logger.info({ event: "svg-sanitised", removed: [...new Set(clean.removed)].slice(0, 20) }, "uploaded SVG sanitised");
    const key = mediaKey(storage.env, id, hash, "original", "svg");
    stored = [{ key, bytes: clean.bytes }];
    values = { kind: "svg", mimeType: "image/svg+xml", width: null, height: null, storageKey: key, variants: [] };
  } else {
    let img;
    try {
      img = await processImage(bytes);
    } catch {
      throw new ApiError(415, "unsupported_media_type", "the image could not be read");
    }
    const original = mediaKey(storage.env, id, hash, "original", img.ext);
    stored = [{ key: original, bytes }];
    const variants = img.variants.map((v) => {
      const key = mediaKey(storage.env, id, hash, v.width, v.format);
      stored.push({ key, bytes: v.bytes });
      return { width: v.width, format: v.format, key, bytes: v.bytes.byteLength };
    });
    values = { kind: "image", mimeType: img.mimeType, width: img.width, height: img.height, storageKey: original, variants };
  }
  return { stored, values };
}

const tooLarge = () => new ApiError(413, "too_large", `the file is larger than ${MEDIA_MAX_BYTES / 1024 / 1024} MB`);

export function registerMediaRoutes(add: AddRoute, deps: ApiDeps) {
  const { db, storage } = deps;

  add(
    "get",
    "/admin/media",
    "editor",
    handle(async (req, res) => {
      const q = parse(mediaListQuery, req.query);
      const conds: SQL[] = [];
      if (q.kind) conds.push(eq(schema.media.kind, q.kind));
      if (q.q) {
        const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        conds.push(or(ilike(schema.media.originalFilename, like), sql`exists (select 1 from media_translations x where x.media_id = ${schema.media.id} and x.alt ilike ${like})`)!);
      }
      const where = conds.length ? and(...conds) : undefined;
      const [total] = await db.select({ n: count() }).from(schema.media).where(where);
      const rows = await db.select({ id: schema.media.id }).from(schema.media).where(where).orderBy(asc(schema.media.createdAt), asc(schema.media.id)).limit(q.pageSize).offset((q.page - 1) * q.pageSize);
      const usage = await mediaUsage(db, rows.map((r) => r.id));
      const items = [];
      for (const r of rows) {
        const v = await mediaView(db, r.id, false);
        if (v) items.push({ ...v, usageCount: usage.get(r.id)?.length ?? 0 });
      }
      res.json({ items, total: Number(total?.n ?? 0), page: q.page, pageSize: q.pageSize });
    }),
  );

  // Upload: type from the bytes, SVG sanitised, raster variants with sharp, alt text per language or decorative.
  add(
    "post",
    "/admin/media",
    "editor",
    handle(async (req, res) => {
      const declared = Number(req.get("content-length") ?? 0);
      if (declared > MEDIA_MAX_BYTES + 64 * 1024) {
        res.set("Connection", "close");
        throw tooLarge();
      }
      const up = await readUpload(req);
      const fields = parse(uploadFields, up.fields);
      const decorative = fields.isDecorative === "true";
      const type = sniffUpload(up.bytes);
      if (!type) throw new ApiError(415, "unsupported_media_type", "only JPEG, PNG, WebP, AVIF and SVG files are accepted");
      const altEn = fields.altEn?.trim() ?? "";
      const altNl = fields.altNl?.trim() ?? "";
      if (!decorative && (!altEn || !altNl)) {
        throw new ApiError(422, "validation_failed", "alt text in both languages is required unless the image is decorative", {
          ...(altEn ? {} : { altEn: "missing" }),
          ...(altNl ? {} : { altNl: "missing" }),
        });
      }
      const hash = sha256(up.bytes);
      const [existing] = await db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.sha256, hash));
      if (existing) {
        res.status(200).json(await mediaView(db, existing.id, false));
        return;
      }
      const id = randomUUID();
      const userId = req.auth!.user.id;
      const { stored, values } = await prepareFile(deps, id, hash, type, up.bytes);
      for (const s of stored) await storage.put(s.key, s.bytes);
      try {
        await db.transaction(async (tx) => {
          await tx.insert(schema.media).values({
            id,
            ...values,
            originalFilename: cleanName(up.filename),
            sha256: hash,
            bytes: up.bytes.byteLength,
            isDecorative: decorative,
            createdBy: userId,
          });
          await writeAlts(tx, id, { en: altEn, nl: altNl }, { en: null, nl: null }, decorative);
          await audit(tx, { userId, action: "create", entityType: "media", entityId: id, details: { kind: values.kind, variants: stored.length - 1 } });
        });
      } catch (error) {
        for (const s of stored) await storage.delete(s.key).catch(() => {});
        throw error;
      }
      res.status(201).json(await mediaView(db, id, false));
    }),
  );

  add(
    "get",
    "/admin/media/:id",
    "editor",
    handle(async (req, res) => {
      const v = await mediaView(db, idParam(req), true);
      if (!v) throw notFound();
      res.json(v);
    }),
  );

  // Replace the file of a media row: same id, alt text and references; new objects, the old ones deleted after the commit
  // (worklog-b6b.md, deviation: route added for the media library's Replace action).
  add(
    "post",
    "/admin/media/:id/replace",
    "editor",
    handle(async (req, res) => {
      const id = idParam(req);
      if (Number(req.get("content-length") ?? 0) > MEDIA_MAX_BYTES + 64 * 1024) {
        res.set("Connection", "close");
        throw tooLarge();
      }
      const [before] = await db.select().from(schema.media).where(eq(schema.media.id, id));
      if (!before) throw notFound();
      const up = await readUpload(req);
      const { version } = parse(replaceFields, up.fields);
      const type = sniffUpload(up.bytes);
      if (!type) throw new ApiError(415, "unsupported_media_type", "only JPEG, PNG, WebP, AVIF and SVG files are accepted");
      const hash = sha256(up.bytes);
      if (hash === before.sha256) {
        res.json(await mediaView(db, id, false));
        return;
      }
      const [other] = await db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.sha256, hash));
      if (other) throw new ApiError(409, "conflict", "this file is already in the library", { file: "duplicate" }, { existingId: other.id });
      const userId = req.auth!.user.id;
      const { stored, values } = await prepareFile(deps, id, hash, type, up.bytes);
      for (const s of stored) await storage.put(s.key, s.bytes);
      try {
        await db.transaction(async (tx) => {
          const done = await tx
            .update(schema.media)
            .set({ ...values, originalFilename: cleanName(up.filename), sha256: hash, bytes: up.bytes.byteLength, version: sql`${schema.media.version} + 1` })
            .where(and(eq(schema.media.id, id), eq(schema.media.version, Number(version))))
            .returning({ id: schema.media.id });
          if (!done.length) throw new ApiError(409, "version_conflict", "the media was changed by someone else; reload it", undefined, { current: await mediaView(tx, id, false) });
          await bumpContentVersion(tx);
          await audit(tx, { userId, action: "update", entityType: "media", entityId: id, details: { fields: ["file"], kind: values.kind, variants: stored.length - 1 } });
        });
      } catch (error) {
        for (const s of stored) await storage.delete(s.key).catch(() => {});
        throw error;
      }
      for (const key of [before.storageKey, ...before.variants.map((v) => v.key)]) await storage.delete(key).catch((err: unknown) => deps.logger.warn({ err, key }, "media object not deleted"));
      res.json(await mediaView(db, id, false));
    }),
  );

  add(
    "put",
    "/admin/media/:id",
    "editor",
    handle(async (req, res) => {
      const id = idParam(req);
      const body = parse(mediaUpdateBody, req.body);
      if (!body.isDecorative && (!body.altEn?.trim() || !body.altNl?.trim())) {
        throw new ApiError(422, "validation_failed", "alt text in both languages is required unless the image is decorative", {
          ...(body.altEn?.trim() ? {} : { altEn: "missing" }),
          ...(body.altNl?.trim() ? {} : { altNl: "missing" }),
        });
      }
      const userId = req.auth!.user.id;
      await db.transaction(async (tx) => {
        const done = await tx
          .update(schema.media)
          .set({ isDecorative: body.isDecorative, focalX: body.focalX, focalY: body.focalY, version: sql`${schema.media.version} + 1` })
          .where(and(eq(schema.media.id, id), eq(schema.media.version, body.version)))
          .returning({ id: schema.media.id });
        if (!done.length) {
          const current = await mediaView(tx, id, false);
          if (!current) throw notFound();
          throw new ApiError(409, "version_conflict", "the media was changed by someone else; reload it", undefined, { current });
        }
        await writeAlts(tx, id, { en: body.altEn, nl: body.altNl }, { en: body.captionEn, nl: body.captionNl }, body.isDecorative);
        await audit(tx, { userId, action: "update", entityType: "media", entityId: id, details: { fields: ["alt", "caption", "isDecorative", "focal"] } });
      });
      res.json(await mediaView(db, id, false));
    }),
  );

  // Delete an unused file: the row and every stored object; 409 with the users while anything refers to it.
  add(
    "delete",
    "/admin/media/:id",
    "editor",
    handle(async (req, res) => {
      const id = idParam(req);
      const [m] = await db.select().from(schema.media).where(eq(schema.media.id, id));
      if (!m) throw notFound();
      const usedBy = (await mediaUsage(db, [id])).get(id) ?? [];
      if (usedBy.length) throw new ApiError(409, "still_referenced", "the file is still used", undefined, { usedBy });
      await db.transaction(async (tx) => {
        await tx.delete(schema.media).where(eq(schema.media.id, id));
        await audit(tx, { userId: req.auth!.user.id, action: "delete", entityType: "media", entityId: id });
      });
      for (const key of [m.storageKey, ...m.variants.map((v) => v.key)]) await storage.delete(key).catch((err: unknown) => deps.logger.warn({ err, key }, "media object not deleted"));
      res.status(204).end();
    }),
  );
}
