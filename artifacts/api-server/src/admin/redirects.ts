import { redirectBody, redirectImportBody, redirectImportQuery, redirectListQuery, redirectTestBody } from "@workspace/api-zod";
import { isSafeLocation, isUnsafePath, normalisePath, redirectDecision, siteUrls } from "@workspace/content";
import { type Database, schema } from "@workspace/db";
import { and, asc, count, eq, ilike, ne, or, type SQL } from "drizzle-orm";
import { audit } from "../audit";
import type { ApiDeps } from "../deps";
import { ApiError, handle, idParam, notFound, parse } from "../http";
import type { AddRoute } from "../routes";
import { bumpRedirectsVersion } from "./content";

// Redirect table (api-design.md 5.4, data-model.md 4.16): normalised sources, no chains, no loops, never a live page.

type Db = Pick<Database, "select" | "insert" | "update" | "delete" | "execute">;
const r = schema.redirects;
const MAX_HOPS = 10;

type Draft = { fromPath: string; toPath: string; statusCode: 301 | 302 | 410; note: string | null };

// Site relative target: normalised path, query and fragment kept. Absolute targets must be https URLs typed as such
// (data-model.md 4.16); scheme-relative and backslash forms ("//host", "/\\host", "/%2F/host") are refused (QA-M1).
export function normaliseTarget(to: string): string | null {
  const v = to.trim();
  if (/^https:\/\//i.test(v)) {
    if (!isSafeLocation(v)) return null;
    try {
      return new URL(v).toString();
    } catch {
      return null;
    }
  }
  if (!v.startsWith("/") || /\s/.test(v) || isUnsafePath(v.split(/[?#]/)[0]!) || !isSafeLocation(v)) return null;
  const cut = v.search(/[?#]/);
  const path = cut < 0 ? v : v.slice(0, cut);
  const rest = cut < 0 ? "" : v.slice(cut);
  const norm = normalisePath(path);
  return (norm ?? path) + rest;
}

const targetPath = (to: string) => (to.startsWith("/") ? (normalisePath(to.split(/[?#]/)[0]!) ?? to.split(/[?#]/)[0]!) : null);

export type RedirectCheck = { ok: true; draft: Draft; resolvedFrom?: string } | { ok: false; status: 409 | 422; fields: Record<string, string> };

// Validates one row against the table: duplicate (409), live page, loop or an unresolvable chain (422). A target that
// is itself a redirect source is replaced by its final destination.
export async function checkRedirect(db: Db, input: { fromPath: string; toPath: string; statusCode: 301 | 302 | 410; note: string | null }, selfId: string | null, livePaths: Set<string>): Promise<RedirectCheck> {
  const from = normalisePath(input.fromPath.trim().split(/[?#]/)[0]!);
  if (!from || !from.startsWith("/") || input.fromPath.includes("?") || input.fromPath.includes("#")) return { ok: false, status: 422, fields: { fromPath: "invalid_path" } };
  if (livePaths.has(from)) return { ok: false, status: 422, fields: { fromPath: "live_page" } };
  const [dup] = await db.select({ id: r.id }).from(r).where(selfId ? and(eq(r.fromPath, from), ne(r.id, selfId)) : eq(r.fromPath, from));
  if (dup) return { ok: false, status: 409, fields: { fromPath: "duplicate" } };
  if (input.statusCode === 410) {
    if (input.toPath.trim()) return { ok: false, status: 422, fields: { toPath: "must_be_empty_for_410" } };
    return { ok: true, draft: { fromPath: from, toPath: "", statusCode: 410, note: input.note } };
  }
  let to = normaliseTarget(input.toPath);
  if (!to) return { ok: false, status: 422, fields: { toPath: "invalid_target" } };
  let resolvedFrom: string | undefined;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const p = targetPath(to);
    if (p === null) break;
    if (p === from) return { ok: false, status: 422, fields: { toPath: "loop" } };
    const [next] = await db.select().from(r).where(selfId ? and(eq(r.fromPath, p), ne(r.id, selfId)) : eq(r.fromPath, p));
    if (!next) break;
    if (next.statusCode === 410) return { ok: false, status: 422, fields: { toPath: "target_is_gone" } };
    if (hop === MAX_HOPS) return { ok: false, status: 422, fields: { toPath: "chain_unresolved" } };
    resolvedFrom ??= to;
    to = next.toPath;
  }
  return { ok: true, draft: { fromPath: from, toPath: to, statusCode: input.statusCode, note: input.note }, resolvedFrom };
}

// Rows that pointed at the new source now point at its target, so no chain is left behind.
async function repointChains(db: Db, draft: Draft, selfId: string): Promise<number> {
  if (draft.statusCode === 410) return 0;
  const moved = await db
    .update(r)
    .set({ toPath: draft.toPath })
    .where(and(eq(r.toPath, draft.fromPath), ne(r.id, selfId)))
    .returning({ id: r.id });
  return moved.length;
}

async function livePathSet(db: Database): Promise<Set<string>> {
  return new Set((await siteUrls(db)).map((u) => u.path));
}

function view(row: typeof r.$inferSelect) {
  return { ...row, lastHitAt: row.lastHitAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

// Minimal CSV reader for "from,to,status" rows (quoted cells allowed).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") {
        cells.push(cur);
        cur = "";
      } else cur += c;
    }
    cells.push(cur);
    rows.push(cells.map((x) => x.trim()));
  }
  return rows;
}

export function registerRedirectRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;

  add(
    "get",
    "/admin/redirects",
    "editor",
    handle(async (req, res) => {
      const q = parse(redirectListQuery, req.query);
      const conds: SQL[] = [];
      if (q.source) conds.push(eq(r.source, q.source));
      if (q.q) {
        const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        conds.push(or(ilike(r.fromPath, like), ilike(r.toPath, like))!);
      }
      const where = conds.length ? and(...conds) : undefined;
      const [total] = await db.select({ n: count() }).from(r).where(where);
      const rows = await db.select().from(r).where(where).orderBy(asc(r.fromPath)).limit(q.pageSize).offset((q.page - 1) * q.pageSize);
      res.json({ items: rows.map(view), total: Number(total?.n ?? 0), page: q.page, pageSize: q.pageSize });
    }),
  );

  // What the site would answer for a path, without saving (shared decision with the site middleware).
  add(
    "post",
    "/admin/redirects/test",
    "editor",
    handle(async (req, res) => {
      const body = parse(redirectTestBody, req.body);
      if (!body.path.startsWith("/")) throw new ApiError(400, "validation_failed", "the path must start with /", { path: "invalid_path" });
      const d = await redirectDecision(db, body.path.split(/[?#]/)[0]!);
      const answer =
        d.kind === "unsafe" ? { status: 404, location: null, rule: "unsafe" }
        : d.kind === "row" ? { status: d.status, location: d.status === 410 ? null : d.to, rule: "table" }
        : d.kind === "gone" ? { status: 410, location: null, rule: "code" }
        : d.kind === "moved" ? { status: 301, location: d.to, rule: "code" }
        : d.kind === "upload" ? (d.to ? { status: 301, location: d.to, rule: "upload" } : { status: 410, location: null, rule: "upload" })
        : d.kind === "canonical" ? { status: 301, location: d.to, rule: "canonical" }
        : { status: null, location: null, rule: "none" };
      res.json(answer);
    }),
  );

  add(
    "post",
    "/admin/redirects/import",
    "admin",
    handle(async (req, res) => {
      const body = parse(redirectImportBody, req.body);
      const apply = parse(redirectImportQuery, req.query).apply === "true";
      const rows = parseCsv(body.csv);
      if (rows[0] && /^from$/i.test(rows[0][0] ?? "")) rows.shift();
      const live = await livePathSet(db);
      const userId = req.auth!.user.id;
      const result = await db.transaction(async (tx) => {
        const created: string[] = [];
        const updated: string[] = [];
        const rejected: { line: number; fromPath: string; fields: Record<string, string> }[] = [];
        for (const [i, cells] of rows.entries()) {
          const [from = "", to = "", status = "301"] = cells;
          const code = Number(status);
          if (![301, 302, 410].includes(code)) {
            rejected.push({ line: i + 1, fromPath: from, fields: { statusCode: "invalid" } });
            continue;
          }
          const norm = normalisePath(from.split(/[?#]/)[0] ?? "");
          const [existing] = norm ? await tx.select().from(r).where(eq(r.fromPath, norm)) : [];
          const check = await checkRedirect(tx, { fromPath: from, toPath: to, statusCode: code as 301, note: existing?.note ?? null }, existing?.id ?? null, live);
          if (!check.ok) {
            rejected.push({ line: i + 1, fromPath: from, fields: check.fields });
            continue;
          }
          if (!apply) {
            (existing ? updated : created).push(check.draft.fromPath);
            continue;
          }
          if (existing) {
            await tx.update(r).set({ toPath: check.draft.toPath, statusCode: check.draft.statusCode }).where(eq(r.id, existing.id));
            await repointChains(tx, check.draft, existing.id);
            updated.push(check.draft.fromPath);
          } else {
            const [row] = await tx.insert(r).values({ ...check.draft, source: "manual", createdBy: userId }).returning();
            await repointChains(tx, check.draft, row!.id);
            created.push(check.draft.fromPath);
          }
        }
        if (apply && created.length + updated.length) {
          await bumpRedirectsVersion(tx);
          await audit(tx, { userId, action: "update", entityType: "redirect", entityId: null, details: { import: true, created: created.length, updated: updated.length } });
        }
        return { applied: apply, created, updated, rejected };
      });
      res.json(result);
    }),
  );

  add(
    "post",
    "/admin/redirects",
    "admin",
    handle(async (req, res) => {
      const body = parse(redirectBody, req.body);
      const check = await checkRedirect(db, body, null, await livePathSet(db));
      if (!check.ok) throw new ApiError(check.status, check.status === 409 ? "conflict" : "validation_failed", "the redirect was refused", check.fields);
      const userId = req.auth!.user.id;
      const row = await db.transaction(async (tx) => {
        const [row] = await tx.insert(r).values({ ...check.draft, source: "manual", createdBy: userId }).returning();
        const repointed = await repointChains(tx, check.draft, row!.id);
        await bumpRedirectsVersion(tx);
        await audit(tx, { userId, action: "create", entityType: "redirect", entityId: row!.id, details: { repointed } });
        return row!;
      });
      res.status(201).json({ ...view(row), ...(check.resolvedFrom ? { resolvedFrom: check.resolvedFrom } : {}) });
    }),
  );

  add(
    "put",
    "/admin/redirects/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      const body = parse(redirectBody, req.body);
      const [existing] = await db.select().from(r).where(eq(r.id, id));
      if (!existing) throw notFound();
      const check = await checkRedirect(db, body, id, await livePathSet(db));
      if (!check.ok) throw new ApiError(check.status, check.status === 409 ? "conflict" : "validation_failed", "the redirect was refused", check.fields);
      const userId = req.auth!.user.id;
      const row = await db.transaction(async (tx) => {
        const [row] = await tx.update(r).set(check.draft).where(eq(r.id, id)).returning();
        const repointed = await repointChains(tx, check.draft, id);
        await bumpRedirectsVersion(tx);
        await audit(tx, { userId, action: "update", entityType: "redirect", entityId: id, details: { fields: ["fromPath", "toPath", "statusCode", "note"], repointed } });
        return row!;
      });
      res.json({ ...view(row), ...(check.resolvedFrom ? { resolvedFrom: check.resolvedFrom } : {}) });
    }),
  );

  add(
    "delete",
    "/admin/redirects/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      await db.transaction(async (tx) => {
        const gone = await tx.delete(r).where(eq(r.id, id)).returning({ id: r.id });
        if (!gone.length) throw notFound();
        await bumpRedirectsVersion(tx);
        await audit(tx, { userId: req.auth!.user.id, action: "delete", entityType: "redirect", entityId: id });
      });
      res.status(204).end();
    }),
  );
}
