import {
  BULK_DATE_FIELDS,
  BULK_HOME_TYPES,
  type BulkItemResult,
  bulkBody,
  bulkDateBody,
  bulkHomeBody,
  LOCALE_KEYS,
  listQuery,
  orderBody,
  publishBody,
  READ_ONLY_FIELDS,
  READ_ONLY_TRANSLATION_FIELDS,
  seoTextProblem,
  type AdminLocale,
  versionBody,
} from "@workspace/api-zod";
import { graphemeLength, SITE_SUFFIX } from "@workspace/content/copy";
import { confirmPlain } from "@workspace/content/rich-text";
import { type Database, schema } from "@workspace/db";
import { itemPath } from "@workspace/i18n";
import { and, asc, count, desc, eq, inArray, max, ne, type SQL, sql } from "drizzle-orm";
import type { Request } from "express";
import { z } from "zod/v4";
import { audit } from "../audit";
import type { ApiDeps } from "../deps";
import { ApiError, handle, idParam, issueFields, notFound, parse, toApiError } from "../http";
import type { AddRoute } from "../routes";
import { REF_TABLES, type RefTable, type Table, type TypeDef, TYPES } from "./content-types";

type Db = Pick<Database, "select" | "insert" | "update" | "delete" | "execute">;
type Row = Record<string, unknown>;
export type ContentRecord = Row & { id: string; version: number; status: string; translations?: Partial<Record<AdminLocale, Row>> };

const TITLE_MAX = 60;
const DESCRIPTION_MAX = 155;

const isObject = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const empty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const shapeKeys = (s: z.ZodObject) => Object.keys(s.shape);

export async function bumpContentVersion(db: Db) {
  await db.update(schema.siteSettings).set({ contentVersion: sql`${schema.siteSettings.contentVersion} + 1` }).where(eq(schema.siteSettings.id, 1));
}
export async function bumpRedirectsVersion(db: Db) {
  await db.update(schema.siteSettings).set({ redirectsVersion: sql`${schema.siteSettings.redirectsVersion} + 1` }).where(eq(schema.siteSettings.id, 1));
}

const toApi = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

// The record as the API returns it: editable fields, join lists, translations, and the server managed fields.
export async function loadRecord(db: Db, def: TypeDef, id: string): Promise<ContentRecord | null> {
  const [p] = (await db.select().from(def.table).where(eq(def.table.id!, id))) as Row[];
  if (!p) return null;
  const joinFields = new Set(def.joins.map((j) => j.field));
  const rec: ContentRecord = {
    id,
    version: p.version as number,
    status: p.status as string,
    ...(def.sorted ? { sortOrder: p.sortOrder } : {}),
    createdAt: toApi(p.createdAt),
    updatedAt: toApi(p.updatedAt),
    createdBy: p.createdBy ?? null,
    updatedBy: p.updatedBy ?? null,
  };
  for (const key of shapeKeys(def.schemas.parent)) if (!joinFields.has(key)) rec[key] = toApi(p[key] ?? null);
  for (const j of def.joins) {
    const rows = (await db
      .select()
      .from(j.table)
      .where(eq(j.table[j.ownerKey]!, id))
      .orderBy(...(j.orderKey ? [asc(j.table[j.orderKey]!)] : []))) as Row[];
    rec[j.field] = rows.map((r) => r[j.targetKey]);
  }
  if (def.tr && def.schemas.translation) {
    const trs = (await db.select().from(def.tr.table).where(eq(def.tr.table[def.tr.fkKey]!, id))) as Row[];
    const keys = shapeKeys(def.schemas.translation);
    rec.translations = {};
    for (const tr of trs) {
      const out: Row = {};
      for (const k of keys) out[k] = toApi(tr[k] ?? null);
      out.isPublished = tr.isPublished;
      rec.translations[tr.locale as AdminLocale] = out;
    }
  }
  return rec;
}

type Input = { parent: Row; translations: Partial<Record<AdminLocale, Row>>; version?: number };

// Body to input: server managed fields are dropped, the rest must match the type's schema exactly.
function readInput(def: TypeDef, body: unknown, needVersion: boolean): Input {
  if (!isObject(body)) throw new ApiError(400, "malformed", "the body must be a JSON object");
  const rest: Row = { ...body };
  let version: number | undefined;
  for (const k of READ_ONLY_FIELDS) {
    if (k === "version") version = rest[k] as number;
    delete rest[k];
  }
  if (needVersion && !(Number.isInteger(version) && (version as number) >= 1)) throw new ApiError(400, "validation_failed", "the version read is required", { version: "required" });
  const rawTr = rest.translations;
  delete rest.translations;
  const parent = parse(def.schemas.parent, rest) as Row;
  const translations: Partial<Record<AdminLocale, Row>> = {};
  if (def.schemas.translation) {
    if (!isObject(rawTr)) throw new ApiError(400, "validation_failed", "translations are required", { translations: "required" });
    const trSchema = z.object({ en: def.schemas.translation.optional(), nl: def.schemas.translation.optional() }).strict();
    const cleaned: Row = {};
    for (const [l, v] of Object.entries(rawTr)) {
      if (isObject(v)) {
        const c = { ...v };
        for (const k of READ_ONLY_TRANSLATION_FIELDS) delete c[k];
        cleaned[l] = c;
      } else cleaned[l] = v;
    }
    const r = trSchema.safeParse(cleaned);
    if (!r.success) {
      const fields = Object.fromEntries(Object.entries(issueFields(r.error)).map(([k, v]) => [k, v]));
      throw new ApiError(400, "validation_failed", "the request does not match the expected shape", fields);
    }
    for (const l of LOCALE_KEYS) if (r.data[l]) translations[l] = r.data[l] as Row;
    const present = LOCALE_KEYS.filter((l) => translations[l]);
    if (!def.perLocale) {
      const missing = LOCALE_KEYS.filter((l) => !translations[l]);
      if (missing.length) throw new ApiError(400, "validation_failed", "every language is required for this type", Object.fromEntries(missing.map((l) => [`translations.${l}`, "required"])));
    } else if (!present.length) throw new ApiError(400, "validation_failed", "at least one language is required", { translations: "required" });
  } else if (rawTr !== undefined) {
    throw new ApiError(400, "validation_failed", "this type has no translations", { translations: "not_allowed" });
  }
  return { parent, translations, version };
}

// Image ids inside a rich text document (blog bodies).
function docImages(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (!isObject(n)) return;
    if (n.type === "image" && isObject(n.attrs) && typeof n.attrs.mediaId === "string") out.push(n.attrs.mediaId);
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return out;
}

function docHasText(doc: unknown): boolean {
  let found = false;
  const walk = (n: unknown) => {
    if (found || !isObject(n)) return;
    if (n.type === "text" && typeof n.text === "string" && n.text.trim()) found = true;
    if (n.type === "image") found = true;
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return found;
}

// Every referenced id must exist (400 with the field name), so a typo never reaches a foreign key error.
async function checkRefs(db: Db, def: TypeDef, input: Input): Promise<void> {
  const wanted: { field: string; table: RefTable; id: string }[] = [];
  for (const [field, table] of Object.entries(def.refs)) {
    const v = input.parent[field];
    if (typeof v === "string") wanted.push({ field, table, id: v });
  }
  for (const j of def.joins) for (const id of (input.parent[j.field] as string[]) ?? []) wanted.push({ field: j.field, table: j.refs, id });
  if (def.media.body) {
    for (const [l, tr] of Object.entries(input.translations)) for (const id of docImages(tr?.[def.media.body])) wanted.push({ field: `${l}.${def.media.body}`, table: "media", id });
  }
  for (const [l, tr] of Object.entries(input.translations)) {
    for (const f of def.media.tr) if (typeof tr?.[f] === "string") wanted.push({ field: `${l}.${f}`, table: "media", id: tr[f] as string });
  }
  const fields: Record<string, string> = {};
  for (const table of [...new Set(wanted.map((w) => w.table))]) {
    const ids = [...new Set(wanted.filter((w) => w.table === table).map((w) => w.id))];
    const t = REF_TABLES[table];
    const found = new Set(((await db.select({ id: t.id! }).from(t).where(inArray(t.id!, ids))) as { id: string }[]).map((r) => r.id));
    for (const w of wanted) if (w.table === table && !found.has(w.id)) fields[w.field] ??= "not_found";
  }
  if (Object.keys(fields).length) throw new ApiError(400, "validation_failed", "a referenced record does not exist", fields);
}

// Admin only fields: an Editor may send the stored value back, never a different one.
function checkAdminOnly(req: Request, def: TypeDef, input: Input, stored: Row | null) {
  if (req.auth?.user.role === "admin") return;
  const fields: Record<string, string> = {};
  for (const k of def.adminOnly) {
    const a = input.parent[k] ?? null;
    const b = stored?.[k] ?? null;
    const same = def.dates.includes(k) && a && b ? new Date(a as string).getTime() === new Date(b as string).getTime() : a === b;
    if (!same) fields[k] = "admin_only";
  }
  if (Object.keys(fields).length) throw new ApiError(403, "forbidden_field", "these fields can only be changed by an Admin", fields);
}

async function checkSlugs(db: Db, def: TypeDef, input: Input, id: string | null) {
  if (!def.tr || !def.schemas.translation || !("slug" in def.schemas.translation.shape)) return;
  const fields: Record<string, string> = {};
  for (const [l, tr] of Object.entries(input.translations)) {
    const s = tr?.slug as string | undefined;
    if (!s) continue;
    const conds: SQL[] = [eq(def.tr.table.locale!, l), eq(def.tr.table.slug!, s)];
    if (id) conds.push(ne(def.tr.table[def.tr.fkKey]!, id));
    const [hit] = await db.select({ n: count() }).from(def.tr.table).where(and(...conds));
    if (Number(hit?.n ?? 0) > 0) fields[`${l}.slug`] = "taken";
  }
  if (Object.keys(fields).length) throw new ApiError(409, "slug_taken", "this slug is used by another record in the same language", fields);
}

const titleLength = (metaTitle: string) => graphemeLength(confirmPlain(metaTitle) + SITE_SUFFIX);

// Publish rules (data-model.md sections 1, 3 and 6, api-design.md 5.1): missing fields per locale, or an empty object.
export async function publishProblems(db: Db, def: TypeDef, rec: Row, locales: readonly AdminLocale[]): Promise<Record<string, string>> {
  const f: Record<string, string> = {};
  for (const k of def.required.parent) if (empty(rec[k])) f[k] = "missing";
  const trs = (rec.translations ?? {}) as Partial<Record<AdminLocale, Row>>;
  if (def.tr) {
    for (const l of locales) {
      const tr = trs[l];
      if (!tr) {
        f[l] = "missing_translation";
        continue;
      }
      for (const k of def.required.tr) if (empty(tr[k])) f[`${l}.${k}`] = "missing";
      for (const k of def.required.rich) if (!docHasText(tr[k])) f[`${l}.${k}`] = "missing";
      for (const k of def.required.lists) {
        const list = tr[k];
        if (!Array.isArray(list) || !list.length || list.some((x) => !isObject(x) || empty(x.title) || empty(x.text))) f[`${l}.${k}`] = "missing";
      }
      if (typeof tr.metaTitle === "string" && tr.metaTitle.trim() && titleLength(tr.metaTitle) > TITLE_MAX) f[`${l}.metaTitle`] = "too_long";
      if (typeof tr.metaDescription === "string" && graphemeLength(confirmPlain(tr.metaDescription)) > DESCRIPTION_MAX) f[`${l}.metaDescription`] = "too_long";
      if (typeof tr.metaTitle === "string" && seoTextProblem(tr.metaTitle, "title")) f[`${l}.metaTitle`] = "invalid_characters";
      if (typeof tr.metaDescription === "string" && seoTextProblem(tr.metaDescription, "description")) f[`${l}.metaDescription`] = "invalid_characters";
    }
  }
  if (def.name === "team-members") {
    if (!rec.consentRecordedAt) f.consentRecordedAt = "missing";
    if (((rec.labelIds as string[]) ?? []).length !== 1) f.labelIds = "exactly_one";
  }
  if (def.name === "client-logos" && !rec.permissionConfirmedAt) f.permissionConfirmedAt = "missing";
  if (def.name === "case-studies" && !((rec.serviceIds as string[]) ?? []).includes(rec.primaryServiceId as string)) f.primaryServiceId = "not_in_services";

  // Alt text: every image the item uses has alt text in each published language, or is decorative.
  if (def.tr) {
    const parentMedia: [string, string][] = def.media.parent.filter((k) => typeof rec[k] === "string").map((k) => [k, rec[k] as string]);
    if (def.media.gallery) for (const id of (rec[def.media.gallery] as string[]) ?? []) parentMedia.push([def.media.gallery, id]);
    const perLocale = locales.map((l) => {
      const tr = trs[l] ?? {};
      const own: [string, string][] = def.media.tr.filter((k) => typeof tr[k] === "string").map((k) => [k, tr[k] as string]);
      if (def.media.body) for (const id of docImages(tr[def.media.body])) own.push([def.media.body, id]);
      return { l, used: [...parentMedia, ...own] };
    });
    const ids = [...new Set(perLocale.flatMap((p) => p.used.map(([, id]) => id)))];
    if (ids.length) {
      const media = await db.select({ id: schema.media.id, decorative: schema.media.isDecorative }).from(schema.media).where(inArray(schema.media.id, ids));
      const alts = await db.select().from(schema.mediaTranslations).where(inArray(schema.mediaTranslations.mediaId, ids));
      for (const { l, used } of perLocale) {
        for (const [field, id] of used) {
          const m = media.find((x) => x.id === id);
          if (!m) f[field] = "not_found";
          else if (!m.decorative && !alts.some((a) => a.mediaId === id && a.locale === l && a.alt.trim())) f[`${l}.alt.${field}`] = "alt_missing";
        }
      }
    }
  }
  return f;
}

const publishedLocales = (rec: ContentRecord): AdminLocale[] =>
  LOCALE_KEYS.filter((l) => (rec.translations?.[l] as Row | undefined)?.isPublished === true);

// Database values for the parent row: dates as Date, join fields left out.
function parentValues(def: TypeDef, parent: Row): Row {
  const joinFields = new Set(def.joins.map((j) => j.field));
  const out: Row = {};
  for (const [k, v] of Object.entries(parent)) {
    if (joinFields.has(k)) continue;
    out[k] = def.dates.includes(k) && typeof v === "string" ? new Date(v) : v;
  }
  return out;
}

async function writeJoins(db: Db, def: TypeDef, id: string, parent: Row) {
  for (const j of def.joins) {
    const ids = (parent[j.field] as string[]) ?? [];
    const existing = (await db.select().from(j.table).where(eq(j.table[j.ownerKey]!, id))) as Row[];
    const keep = new Set(ids);
    const gone = existing.filter((r) => !keep.has(r[j.targetKey] as string)).map((r) => r[j.targetKey] as string);
    if (gone.length) await db.delete(j.table).where(and(eq(j.table[j.ownerKey]!, id), inArray(j.table[j.targetKey]!, gone)));
    const have = new Set(existing.map((r) => r[j.targetKey] as string));
    for (const [i, target] of ids.entries()) {
      if (have.has(target)) {
        if (j.orderKey) await db.update(j.table).set({ [j.orderKey]: i }).where(and(eq(j.table[j.ownerKey]!, id), eq(j.table[j.targetKey]!, target)));
        continue;
      }
      const row: Row = { [j.ownerKey]: id, [j.targetKey]: target };
      if (j.orderKey) row[j.orderKey] = i;
      if (j.appendKey) {
        const [m] = await db.select({ m: max(j.table[j.appendKey]!) }).from(j.table).where(eq(j.table[j.targetKey]!, target));
        row[j.appendKey] = Number(m?.m ?? -1) + 1;
      }
      await db.insert(j.table).values(row);
    }
  }
}

// post_media_refs: the images inside each language's body (api-design.md 5.1, posts).
async function writePostRefs(db: Db, id: string, translations: Partial<Record<AdminLocale, Row>>) {
  await db.delete(schema.postMediaRefs).where(eq(schema.postMediaRefs.postId, id));
  for (const [l, tr] of Object.entries(translations)) {
    for (const mediaId of [...new Set(docImages(tr?.body))]) await db.insert(schema.postMediaRefs).values({ postId: id, locale: l as AdminLocale, mediaId });
  }
}

async function writeTranslations(db: Db, def: TypeDef, id: string, translations: Partial<Record<AdminLocale, Row>>) {
  if (!def.tr) return;
  const fk = def.tr.table[def.tr.fkKey]!;
  for (const l of LOCALE_KEYS) {
    const tr = translations[l];
    const where = and(eq(fk, id), eq(def.tr.table.locale!, l));
    if (!tr) {
      await db.delete(def.tr.table).where(where);
      continue;
    }
    const updated = (await db.update(def.tr.table).set(tr).where(where).returning()) as Row[];
    if (!updated.length) await db.insert(def.tr.table).values({ ...tr, [def.tr.fkKey]: id, locale: l, isPublished: false });
  }
}

// Old URL of a published translation redirects to the new one, in the same transaction (data-model.md section 3).
export async function slugRedirect(db: Db, item: NonNullable<TypeDef["item"]>, locale: AdminLocale, oldSlug: string, newSlug: string, userId: string) {
  const from = itemPath(item, locale, oldSlug);
  const to = itemPath(item, locale, newSlug);
  // The new URL must not stay shadowed by an older redirect, and nothing may point at the old URL (no chains).
  await db.delete(schema.redirects).where(eq(schema.redirects.fromPath, to));
  await db.update(schema.redirects).set({ toPath: to }).where(eq(schema.redirects.toPath, from));
  const [row] = await db
    .insert(schema.redirects)
    .values({ fromPath: from, toPath: to, statusCode: 301, source: "slug_change", createdBy: userId })
    .onConflictDoUpdate({ target: schema.redirects.fromPath, set: { toPath: to, statusCode: 301, source: "slug_change" } })
    .returning({ id: schema.redirects.id });
  await bumpRedirectsVersion(db);
  await audit(db, { userId, action: "create", entityType: "redirect", entityId: row!.id, details: { source: "slug_change" } });
  return { fromPath: from, toPath: to };
}

const changedFields = (before: Row, after: Row): string[] => {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((k) => !["version", "updatedAt", "updatedBy", "status", "createdAt", "createdBy", "id", "sortOrder"].includes(k)).filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
};

async function hasBeenPublished(db: Db, entity: string, id: string, status: string): Promise<boolean> {
  if (status !== "draft") return true;
  const [hit] = await db
    .select({ n: count() })
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.entityType, entity), eq(schema.auditLog.entityId, id), eq(schema.auditLog.action, "publish")));
  return Number(hit?.n ?? 0) > 0;
}

function conflict(current: ContentRecord | null): ApiError {
  if (!current) return notFound();
  return new ApiError(409, "version_conflict", "the record was changed by someone else; reload it", undefined, { current });
}

export function registerContentRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;
  for (const def of Object.values(TYPES)) {
    const base = `/admin/${def.name}`;
    const t = def.table;

    add(
      "get",
      base,
      "editor",
      handle(async (req, res) => {
        const q = parse(listQuery, req.query);
        if (q.labelId && def.name !== "team-members") throw new ApiError(400, "validation_failed", "labelId filters team members only", { labelId: "not_allowed" });
        const conds: SQL[] = [];
        if (q.status) conds.push(eq(t.status!, q.status));
        if (q.labelId) conds.push(sql`exists (select 1 from team_member_labels x where x.team_member_id = ${t.id} and x.label_id = ${q.labelId})`);
        if (q.q) {
          const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
          const parts: SQL[] = [];
          if (def.title.parent) parts.push(sql`${t[def.title.parent]} ilike ${like}`);
          if (def.tr && def.title.tr) {
            const trTable = def.tr.table;
            parts.push(sql`exists (select 1 from ${trTable} x where ${sql.raw(`x.${fkColumn(def)}`)} = ${t.id} and ${sql.raw(`x.${snake(def.title.tr)}`)} ilike ${like})`);
          }
          if (parts.length) conds.push(sql`(${sql.join(parts, sql` or `)})`);
        }
        const where = conds.length ? and(...conds) : undefined;
        const [total] = await db.select({ n: count() }).from(t).where(where);
        const order = def.sorted ? [asc(t.sortOrder!), asc(t.id!)] : [desc(t.publishedAt!), asc(t.id!)];
        const rows = (await db
          .select()
          .from(t)
          .where(where)
          .orderBy(...order)
          .limit(q.pageSize)
          .offset((q.page - 1) * q.pageSize)) as Row[];
        const ids = rows.map((r) => r.id as string);
        const trs = def.tr && ids.length ? ((await db.select().from(def.tr.table).where(inArray(def.tr.table[def.tr.fkKey]!, ids))) as Row[]) : [];
        const userIds = [...new Set(rows.map((r) => r.updatedBy).filter(Boolean) as string[])];
        const users = userIds.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, userIds)) : [];
        const items = rows.map((r) => ({
          id: r.id,
          status: r.status,
          version: r.version,
          ...(def.sorted ? { sortOrder: r.sortOrder } : {}),
          ...(def.title.parent ? { title: r[def.title.parent] } : {}),
          translations: Object.fromEntries(
            trs
              .filter((x) => x[def.tr!.fkKey] === r.id)
              .map((x) => [x.locale, { title: def.title.tr ? (x[def.title.tr] ?? null) : null, slug: x.slug ?? null, isPublished: x.isPublished }]),
          ),
          updatedAt: toApi(r.updatedAt),
          updatedBy: users.find((u) => u.id === r.updatedBy) ?? null,
        }));
        res.json({ items, total: Number(total?.n ?? 0), page: q.page, pageSize: q.pageSize });
      }),
    );

    // Registered before "/:id" so "order" is not read as an id.
    add(
      "put",
      `${base}/order`,
      "editor",
      handle(async (req, res) => {
        const body = parse(orderBody, req.body);
        if (!def.sorted) throw new ApiError(422, "validation_failed", "this type is ordered by its date", { ids: "not_orderable" });
        if (body.labelId && def.name !== "team-members") throw new ApiError(400, "validation_failed", "labelId orders team members only", { labelId: "not_allowed" });
        const userId = req.auth!.user.id;
        await db.transaction(async (tx) => {
          if (body.labelId) {
            const tml = schema.teamMemberLabels;
            const stored = await tx.select().from(tml).where(eq(tml.labelId, body.labelId));
            sameSet(stored.map((r) => r.teamMemberId), body.ids);
            for (const [i, id] of body.ids.entries()) {
              const cur = stored.find((r) => r.teamMemberId === id)!;
              if (cur.sortOrder !== i) await tx.update(tml).set({ sortOrder: i }).where(and(eq(tml.labelId, body.labelId), eq(tml.teamMemberId, id)));
            }
          } else {
            const stored = (await tx.select({ id: t.id!, sortOrder: t.sortOrder! }).from(t)) as { id: string; sortOrder: number }[];
            sameSet(stored.map((r) => r.id), body.ids);
            for (const [i, id] of body.ids.entries()) {
              const cur = stored.find((r) => r.id === id)!;
              if (cur.sortOrder !== i) await tx.update(t).set({ sortOrder: i, version: sql`${t.version} + 1`, updatedBy: userId }).where(eq(t.id!, id));
            }
          }
          await bumpContentVersion(tx);
          await audit(tx, { userId, action: "update", entityType: def.entity, entityId: null, details: { fields: ["sortOrder"], count: body.ids.length, ...(body.labelId ? { labelId: body.labelId } : {}) } });
        });
        res.status(204).end();
      }),
    );

    // Bulk routes, before "/:id/..." so "bulk" is not read as an id. Delete and the date have their own Admin routes.
    const bulk = (name: string, level: "editor" | "admin", act: (id: string, version: number, userId: string) => Promise<unknown>) =>
      add(
        "post",
        `${base}/bulk/${name}`,
        level,
        handle(async (req, res) => {
          const { items } = parse(bulkBody, req.body);
          res.json(await eachItem(req, items, (id, version) => act(id, version, req.auth!.user.id)));
        }),
      );
    bulk("publish", "editor", (id, version, userId) => publishRecord(def, id, { version }, userId));
    bulk("unpublish", "editor", (id, version, userId) => unpublishRecord(def, id, { version }, userId));
    bulk("archive", "editor", (id, version, userId) => archiveRecord(def, id, version, userId));
    bulk("delete", "admin", (id, version, userId) => deleteRecord(def, id, version, userId));
    if (BULK_HOME_TYPES.includes(def.name)) {
      add(
        "post",
        `${base}/bulk/show-on-home`,
        "editor",
        handle(async (req, res) => {
          const { items, showOnHome } = parse(bulkHomeBody, req.body);
          res.json(await eachItem(req, items, (id, version) => saveField(req, def, id, version, "showOnHome", showOnHome)));
        }),
      );
    }
    const dateField = BULK_DATE_FIELDS[def.name];
    if (dateField) {
      add(
        "post",
        `${base}/bulk/confirmed-date`,
        "admin",
        handle(async (req, res) => {
          const { items, date } = parse(bulkDateBody, req.body);
          res.json(await eachItem(req, items, (id, version) => saveField(req, def, id, version, dateField, date)));
        }),
      );
    }

    add(
      "get",
      `${base}/:id`,
      "editor",
      handle(async (req, res) => {
        const rec = await loadRecord(db, def, idParam(req));
        if (!rec) throw notFound();
        res.json(rec);
      }),
    );

    add(
      "post",
      base,
      "editor",
      handle(async (req, res) => {
        const input = readInput(def, req.body, false);
        checkAdminOnly(req, def, input, null);
        await checkRefs(db, def, input);
        await checkSlugs(db, def, input, null);
        const userId = req.auth!.user.id;
        const id = await db.transaction(async (tx) => {
          let sortOrder: number | undefined;
          if (def.sorted) {
            const [m] = await tx.select({ m: max(t.sortOrder!) }).from(t);
            sortOrder = Number(m?.m ?? -1) + 1;
          }
          const [row] = (await tx
            .insert(t)
            .values({ ...parentValues(def, input.parent), status: "draft", version: 1, createdBy: userId, updatedBy: userId, ...(def.sorted ? { sortOrder } : {}) })
            .returning({ id: t.id! })) as { id: string }[];
          await writeTranslations(tx, def, row!.id, input.translations);
          await writeJoins(tx, def, row!.id, input.parent);
          if (def.name === "posts") await writePostRefs(tx, row!.id, input.translations);
          await audit(tx, { userId, action: "create", entityType: def.entity, entityId: row!.id, details: { locales: Object.keys(input.translations) } });
          return row!.id;
        });
        res.status(201).json(await loadRecord(db, def, id));
      }),
    );

    add(
      "put",
      `${base}/:id`,
      "editor",
      handle(async (req, res) => {
        const id = idParam(req);
        const createdRedirects = await saveRecord(req, def, id, readInput(def, req.body, true));
        res.json({ ...(await loadRecord(db, def, id)), ...(createdRedirects.length ? { createdRedirects } : {}) });
      }),
    );

    add(
      "post",
      `${base}/:id/publish`,
      "editor",
      handle(async (req, res) => {
        const id = idParam(req);
        await publishRecord(def, id, parse(publishBody, req.body), req.auth!.user.id);
        res.json(await loadRecord(db, def, id));
      }),
    );

    add(
      "post",
      `${base}/:id/unpublish`,
      "editor",
      handle(async (req, res) => {
        const id = idParam(req);
        await unpublishRecord(def, id, parse(publishBody, req.body), req.auth!.user.id);
        res.json(await loadRecord(db, def, id));
      }),
    );

    add(
      "post",
      `${base}/:id/archive`,
      "editor",
      handle(async (req, res) => {
        const id = idParam(req);
        await archiveRecord(def, id, parse(versionBody, req.body).version, req.auth!.user.id);
        res.json(await loadRecord(db, def, id));
      }),
    );

    // Hard delete, Admin only; refused while other rows reference the record (409 from the foreign keys).
    add(
      "delete",
      `${base}/:id`,
      "admin",
      handle(async (req, res) => {
        await deleteRecord(def, idParam(req), null, req.auth!.user.id);
        res.status(204).end();
      }),
    );
  }

  // The single actions; the bulk routes call the same functions for each item.
  type Versioned = { version: number; locales?: AdminLocale[] };

  async function current(def: TypeDef, id: string, version: number): Promise<ContentRecord> {
    const rec = await loadRecord(db, def, id);
    if (!rec) throw notFound();
    if (rec.version !== version) throw conflict(rec);
    return rec;
  }

  async function saveRecord(req: Request, def: TypeDef, id: string, input: Input): Promise<{ fromPath: string; toPath: string }[]> {
    const t = def.table;
    const stored = await loadRecord(db, def, id);
    if (!stored) throw notFound();
    if (stored.version !== input.version) throw conflict(stored);
    checkAdminOnly(req, def, input, stored);
    await checkRefs(db, def, input);
    await checkSlugs(db, def, input, id);
    if (def.name === "labels" && input.parent.key !== stored.key && (await hasBeenPublished(db, def.entity, id, stored.status))) {
      throw new ApiError(422, "validation_failed", "a label key is fixed after the first publish", { key: "fixed_after_publish" });
    }
    // A published record must still pass the publish rules after the change (api-design.md 5.1).
    const live = stored.status === "published" ? publishedLocales(stored) : [];
    if (stored.status === "published") {
      const next = { ...input.parent, translations: input.translations };
      const problems = await publishProblems(db, def, next, def.tr ? live.filter((l) => input.translations[l] || !def.perLocale) : []);
      for (const l of live) if (def.tr && !input.translations[l]) problems[l] = "published_translation_removed";
      if (Object.keys(problems).length) throw new ApiError(422, "publish_rules_failed", "the change breaks a publish rule of this published record", problems);
    }
    const userId = req.auth!.user.id;
    return db.transaction(async (tx) => {
      const updated = await tx
        .update(t)
        .set({ ...parentValues(def, input.parent), version: sql`${t.version} + 1`, updatedBy: userId })
        .where(and(eq(t.id!, id), eq(t.version!, input.version!)))
        .returning({ id: t.id! });
      if (!updated.length) throw conflict(await loadRecord(tx, def, id));
      await writeTranslations(tx, def, id, input.translations);
      await writeJoins(tx, def, id, input.parent);
      if (def.name === "posts") await writePostRefs(tx, id, input.translations);
      const redirects: { fromPath: string; toPath: string }[] = [];
      if (def.item && stored.status === "published") {
        for (const l of live) {
          const before = stored.translations?.[l]?.slug as string | undefined;
          const after = input.translations[l]?.slug as string | undefined;
          if (before && after && before !== after) redirects.push(await slugRedirect(tx, def.item, l, before, after, userId));
        }
      }
      const before: Row = { ...stored };
      const after: Row = { ...stored, ...input.parent };
      const fields = changedFields(before, after);
      for (const l of LOCALE_KEYS) {
        const a = (stored.translations?.[l] ?? {}) as Row;
        const b = (input.translations[l] ?? {}) as Row;
        for (const k of changedFields({ ...a, isPublished: undefined }, b)) fields.push(`${l}.${k}`);
      }
      await audit(tx, { userId, action: "update", entityType: def.entity, entityId: id, details: { fields } });
      return redirects;
    });
  }

  async function publishRecord(def: TypeDef, id: string, body: Versioned, userId: string) {
    const rec = await current(def, id, body.version);
    if (body.locales && !def.perLocale) throw new ApiError(400, "validation_failed", "this type publishes every language together", { locales: "not_allowed" });
    const locales: AdminLocale[] = !def.tr ? [] : def.perLocale ? (body.locales ?? LOCALE_KEYS.filter((l) => rec.translations?.[l])) : [...LOCALE_KEYS];
    const problems = await publishProblems(db, def, rec, locales);
    if (Object.keys(problems).length) throw new ApiError(422, "publish_rules_failed", "the record cannot be published yet", problems);
    await setStatus(db, def, rec, "published", locales, userId, "publish");
  }

  async function unpublishRecord(def: TypeDef, id: string, body: Versioned, userId: string) {
    const rec = await current(def, id, body.version);
    if (body.locales && !def.perLocale) throw new ApiError(400, "validation_failed", "this type unpublishes every language together", { locales: "not_allowed" });
    const off = body.locales ?? [...LOCALE_KEYS];
    const remaining = publishedLocales(rec).filter((l) => !off.includes(l));
    const status = def.perLocale && remaining.length && rec.status === "published" ? "published" : "draft";
    await setStatus(db, def, rec, status, off, userId, "unpublish");
  }

  async function archiveRecord(def: TypeDef, id: string, version: number, userId: string) {
    await setStatus(db, def, await current(def, id, version), "archived", [...LOCALE_KEYS], userId, "archive");
  }

  // The bulk list sends the version it showed; the edit screen deletes without one.
  async function deleteRecord(def: TypeDef, id: string, version: number | null, userId: string) {
    const t = def.table;
    await db.transaction(async (tx) => {
      const gone = await tx
        .delete(t)
        .where(version === null ? eq(t.id!, id) : and(eq(t.id!, id), eq(t.version!, version)))
        .returning({ id: t.id! });
      if (!gone.length) throw conflict(await loadRecord(tx, def, id));
      await bumpContentVersion(tx);
      await audit(tx, { userId, action: "delete", entityType: def.entity, entityId: id });
    });
  }

  // One field changed on the stored record, saved as the edit screen saves it.
  async function saveField(req: Request, def: TypeDef, id: string, version: number, field: string, value: unknown) {
    const stored = await current(def, id, version);
    await saveRecord(req, def, id, readInput(def, { ...stored, [field]: value }, true));
  }

  // One item after another, so a bulk action never holds more than one connection; a refused item does not stop the rest.
  async function eachItem(req: Request, items: { id: string; version: number }[], act: (id: string, version: number) => Promise<unknown>): Promise<{ results: BulkItemResult[] }> {
    const results: BulkItemResult[] = [];
    for (const { id, version } of items) {
      try {
        await act(id, version);
        results.push({ id, ok: true });
      } catch (error) {
        const e = toApiError(error, req);
        results.push({ id, ok: false, error: { code: e.code, ...(e.fields ? { fields: e.fields } : {}) } });
      }
    }
    return { results };
  }

  // publish: the given locales go live; unpublish and archive: the given locales go offline.
  async function setStatus(db: Db & Pick<Database, "transaction">, def: TypeDef, rec: ContentRecord, status: string, locales: AdminLocale[], userId: string, action: "publish" | "unpublish" | "archive") {
    await db.transaction(async (tx) => {
      const t = def.table;
      const done = await tx
        .update(t)
        .set({ status, version: sql`${t.version} + 1`, updatedBy: userId })
        .where(and(eq(t.id!, rec.id), eq(t.version!, rec.version)))
        .returning({ id: t.id! });
      if (!done.length) throw conflict(await loadRecord(tx, def, rec.id));
      if (def.tr && locales.length) {
        await tx
          .update(def.tr.table)
          .set({ isPublished: action === "publish" })
          .where(and(eq(def.tr.table[def.tr.fkKey]!, rec.id), inArray(def.tr.table.locale!, locales)));
      }
      await bumpContentVersion(tx);
      await audit(tx, { userId, action, entityType: def.entity, entityId: rec.id, details: { locales } });
    });
  }
}

function sameSet(stored: string[], sent: string[]) {
  const a = new Set(stored);
  if (a.size !== sent.length || sent.some((id) => !a.has(id))) throw new ApiError(400, "validation_failed", "the ids must be exactly the stored set", { ids: "set_differs" });
}

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const fkColumn = (def: TypeDef) => snake(def.tr!.fkKey);

export type { Table };
