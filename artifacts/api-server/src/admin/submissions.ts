import { submissionExportQuery, submissionListQuery, submissionPatchBody } from "@workspace/api-zod";
import { schema } from "@workspace/db";
import { and, count, desc, eq, gte, ilike, inArray, lt, or, type SQL } from "drizzle-orm";
import { audit } from "../audit";
import type { ApiDeps } from "../deps";
import { ApiError, handle, idParam, notFound, parse } from "../http";
import type { AddRoute } from "../routes";

// Contact submissions, Admin only (api-design.md 5.5).

const cs = schema.contactSubmissions;

// A cell a spreadsheet would read as a formula gets a leading apostrophe (also tab and carriage return, OWASP CSV
// injection guidance), then every cell is quoted.
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export const CSV_COLUMNS = ["id", "createdAt", "locale", "name", "email", "company", "topic", "message", "sourcePath", "status", "emailStatus", "emailAttempts", "emailedAt"] as const;

export function submissionsCsv(rows: Record<string, unknown>[]): string {
  const lines = [CSV_COLUMNS.map(csvCell).join(","), ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(","))];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

// "2026-12-18" counts as the whole day for "to".
const dayStart = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00Z` : s);
const dayEnd = (s: string) => (s.length === 10 ? new Date(new Date(`${s}T00:00:00Z`).getTime() + 86_400_000) : new Date(s));

function filters(q: { status?: string; emailStatus?: string; from?: string; to?: string; q?: string }): SQL | undefined {
  const conds: SQL[] = [];
  if (q.status) conds.push(eq(cs.status, q.status as "new"));
  if (q.emailStatus) conds.push(eq(cs.emailStatus, q.emailStatus as "sent"));
  if (q.from) conds.push(gte(cs.createdAt, dayStart(q.from)));
  if (q.to) conds.push(lt(cs.createdAt, dayEnd(q.to)));
  if (q.q) {
    const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conds.push(or(ilike(cs.name, like), ilike(cs.email, like), ilike(cs.company, like), ilike(cs.message, like))!);
  }
  return conds.length ? and(...conds) : undefined;
}

// The stored IP hash and user agent stay out of the admin views.
function view(row: typeof cs.$inferSelect) {
  const { ipHash: _ip, userAgent: _ua, ...rest } = row;
  return { ...rest, createdAt: row.createdAt.toISOString(), emailedAt: row.emailedAt?.toISOString() ?? null };
}

export function registerSubmissionRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;

  add(
    "get",
    "/admin/submissions",
    "admin",
    handle(async (req, res) => {
      const q = parse(submissionListQuery, req.query);
      const where = filters(q);
      const [total] = await db.select({ n: count() }).from(cs).where(where);
      const rows = await db.select().from(cs).where(where).orderBy(desc(cs.createdAt), desc(cs.id)).limit(q.pageSize).offset((q.page - 1) * q.pageSize);
      res.json({ items: rows.map(view), total: Number(total?.n ?? 0), page: q.page, pageSize: q.pageSize });
    }),
  );

  // Registered before "/:id" so the file name is not read as an id.
  add(
    "get",
    "/admin/submissions/export.csv",
    "admin",
    handle(async (req, res) => {
      const q = parse(submissionExportQuery, req.query);
      const rows = await db.select().from(cs).where(filters(q)).orderBy(desc(cs.createdAt));
      await audit(db, { userId: req.auth!.user.id, action: "export", entityType: "contact_submission", entityId: null, details: { rows: rows.length, filters: Object.keys(q) } });
      res
        .status(200)
        .set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="submissions-${new Date().toISOString().slice(0, 10)}.csv"` })
        .send(submissionsCsv(rows));
    }),
  );

  // The first open marks a new submission read.
  add(
    "get",
    "/admin/submissions/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      const userId = req.auth!.user.id;
      const row = await db.transaction(async (tx) => {
        const [marked] = await tx.update(cs).set({ status: "read" }).where(and(eq(cs.id, id), eq(cs.status, "new"))).returning();
        if (marked) {
          await audit(tx, { userId, action: "update", entityType: "contact_submission", entityId: id, details: { fields: ["status"], on: "first_open" } });
          return marked;
        }
        const [found] = await tx.select().from(cs).where(eq(cs.id, id));
        return found;
      });
      if (!row) throw notFound();
      res.json(view(row));
    }),
  );

  add(
    "patch",
    "/admin/submissions/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      const body = parse(submissionPatchBody, req.body);
      const row = await db.transaction(async (tx) => {
        const [row] = await tx.update(cs).set({ status: body.status }).where(eq(cs.id, id)).returning();
        if (!row) throw notFound();
        await audit(tx, { userId: req.auth!.user.id, action: "update", entityType: "contact_submission", entityId: id, details: { fields: ["status"] } });
        return row;
      });
      res.json(view(row));
    }),
  );

  // Sends the notification again. A pending row belongs to the send job (in flight or waiting for a retry): 409.
  add(
    "post",
    "/admin/submissions/:id/resend",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      const claimed = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(cs)
          .set({ emailStatus: "pending", emailAttempts: 0, emailLastError: null })
          .where(and(eq(cs.id, id), inArray(cs.emailStatus, ["sent", "failed"])))
          .returning({ id: cs.id });
        if (row) await audit(tx, { userId: req.auth!.user.id, action: "update", entityType: "contact_submission", entityId: id, details: { resend: true } });
        return Boolean(row);
      });
      if (!claimed) {
        const [exists] = await db.select({ id: cs.id }).from(cs).where(eq(cs.id, id));
        if (!exists) throw notFound();
        throw new ApiError(409, "conflict", "a notification for this submission is already in progress");
      }
      const outcome = await deps.contact.deliver(id, 0);
      const [after] = await db.select().from(cs).where(eq(cs.id, id));
      res.json({ outcome, submission: after ? view(after) : null });
    }),
  );

  add(
    "delete",
    "/admin/submissions/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      await db.transaction(async (tx) => {
        const gone = await tx.delete(cs).where(eq(cs.id, id)).returning({ id: cs.id });
        if (!gone.length) throw notFound();
        await audit(tx, { userId: req.auth!.user.id, action: "delete", entityType: "contact_submission", entityId: id });
      });
      res.status(204).end();
    }),
  );
}
