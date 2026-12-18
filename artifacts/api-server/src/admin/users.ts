import { auditQuery, createUserBody, emptyQuery, profileBody, updateUserBody } from "@workspace/api-zod";
import { type Database, schema } from "@workspace/db";
import { and, asc, count, desc, eq, gte, lt, type SQL, sql } from "drizzle-orm";
import { audit } from "../audit";
import { authLink, issueAuthToken, sendAuthLink } from "../auth/tokens";
import type { ApiDeps } from "../deps";
import { ApiError, handle, idParam, notFound, parse } from "../http";
import type { AddRoute } from "../routes";

// Users (api-design.md 5.6), content export and audit log (5.7).

const u = schema.users;
type Tx = Pick<Database, "select" | "execute">;

const userView = (row: typeof u.$inferSelect) => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  status: row.status,
  lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

// Locks the active Admin rows, so two requests cannot each remove "the other" last Admin.
async function otherActiveAdmins(tx: Tx, exceptId: string): Promise<number> {
  const r = await tx.execute<{ id: string }>(sql`select id from users where role = 'admin' and status = 'active' and id <> ${exceptId} for update`);
  return r.rows.length;
}

const dayStart = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00Z` : s);
const dayEnd = (s: string) => (s.length === 10 ? new Date(new Date(`${s}T00:00:00Z`).getTime() + 86_400_000) : new Date(s));

export function registerUserRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;

  add(
    "get",
    "/admin/users",
    "admin",
    handle(async (_req, res) => {
      const rows = await db.select().from(u).orderBy(asc(u.email));
      res.json({ items: rows.map(userView) });
    }),
  );

  // Invites a user: no password, an invite token, and the link once in the reply (auth-and-roles.md section 7).
  add(
    "post",
    "/admin/users",
    "admin",
    handle(async (req, res) => {
      const body = parse(createUserBody, req.body);
      const [taken] = await db.select({ id: u.id }).from(u).where(eq(u.email, body.email));
      if (taken) throw new ApiError(409, "conflict", "a user with this email exists", { email: "taken" });
      const adminId = req.auth!.user.id;
      const { user, token } = await db.transaction(async (tx) => {
        const [user] = await tx.insert(u).values({ email: body.email, name: body.name.trim(), role: body.role, status: "invited", createdBy: adminId }).returning();
        const token = await issueAuthToken(tx, user!.id, "invite", adminId);
        await audit(tx, { userId: adminId, action: "invite", entityType: "user", entityId: user!.id, details: { role: body.role } });
        return { user: user!, token };
      });
      const inviteLink = authLink(deps.siteUrl, "invite", token);
      await sendAuthLink(deps, { userId: user.id, email: user.email }, "invite", inviteLink);
      res.status(201).json({ user: userView(user), inviteLink });
    }),
  );

  add(
    "put",
    "/admin/users/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      const body = parse(updateUserBody, req.body);
      const adminId = req.auth!.user.id;
      const row = await db.transaction(async (tx) => {
        const [cur] = await tx.select().from(u).where(eq(u.id, id));
        if (!cur) throw notFound();
        if (body.status === "invited" && cur.status !== "invited") throw new ApiError(422, "validation_failed", "an active or disabled user cannot go back to invited", { status: "invalid_transition" });
        if (body.status === "active" && cur.status === "invited") throw new ApiError(422, "validation_failed", "an invited user becomes active by accepting the invitation", { status: "invalid_transition" });
        const leavesAdmins = cur.role === "admin" && cur.status === "active" && (body.role !== "admin" || body.status !== "active");
        if (leavesAdmins && (await otherActiveAdmins(tx, id)) === 0) throw new ApiError(409, "conflict", "this would leave no active Admin", { role: "last_admin" });
        const [row] = await tx.update(u).set({ name: body.name.trim(), role: body.role, status: body.status }).where(eq(u.id, id)).returning();
        if (body.status !== "active") await tx.delete(schema.sessions).where(eq(schema.sessions.userId, id));
        if (body.role !== cur.role) await audit(tx, { userId: adminId, action: "role_change", entityType: "user", entityId: id, details: { from: cur.role, to: body.role } });
        const fields = (["name", "status"] as const).filter((k) => (k === "name" ? body.name.trim() !== cur.name : body.status !== cur.status));
        if (fields.length || body.role === cur.role) await audit(tx, { userId: adminId, action: "update", entityType: "user", entityId: id, details: { fields } });
        return row!;
      });
      res.json(userView(row));
    }),
  );

  add(
    "post",
    "/admin/users/:id/reset-link",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      parse(emptyQuery, req.body ?? {});
      const [user] = await db.select().from(u).where(eq(u.id, id));
      if (!user) throw notFound();
      if (user.status !== "active") throw new ApiError(409, "conflict", "only an active user can get a reset link", { status: user.status });
      const token = await db.transaction(async (tx) => {
        const t = await issueAuthToken(tx, id, "password_reset", req.auth!.user.id);
        await audit(tx, { userId: req.auth!.user.id, action: "password_reset", entityType: "user", entityId: id, details: { issuedByAdmin: true } });
        return t;
      });
      const resetLink = authLink(deps.siteUrl, "password_reset", token);
      await sendAuthLink(deps, { userId: id, email: user.email }, "password_reset", resetLink);
      res.json({ resetLink });
    }),
  );

  add(
    "delete",
    "/admin/users/:id",
    "admin",
    handle(async (req, res) => {
      const id = idParam(req);
      await db.transaction(async (tx) => {
        const [cur] = await tx.select().from(u).where(eq(u.id, id));
        if (!cur) throw notFound();
        if (cur.status === "active") throw new ApiError(409, "conflict", "disable the user before deleting", { status: "active" });
        await tx.delete(u).where(eq(u.id, id));
        await audit(tx, { userId: req.auth!.user.id, action: "delete", entityType: "user", entityId: id });
      });
      res.status(204).end();
    }),
  );

  add(
    "put",
    "/admin/profile",
    "editor",
    handle(async (req, res) => {
      const body = parse(profileBody, req.body);
      const me = req.auth!.user.id;
      const row = await db.transaction(async (tx) => {
        const [row] = await tx.update(u).set({ name: body.name.trim() }).where(eq(u.id, me)).returning();
        await audit(tx, { userId: me, action: "update", entityType: "user", entityId: me, details: { fields: ["name"] } });
        return row!;
      });
      res.json(userView(row));
    }),
  );

  // Every content table with translations, media rows (no files), redirects and settings without recipients.
  add(
    "get",
    "/admin/export/content.json",
    "admin",
    handle(async (req, res) => {
      parse(emptyQuery, req.query);
      const s = schema;
      const tables = {
        labels: s.labels,
        label_translations: s.labelTranslations,
        locations: s.locations,
        location_translations: s.locationTranslations,
        location_labels: s.locationLabels,
        services: s.services,
        service_translations: s.serviceTranslations,
        service_labels: s.serviceLabels,
        team_members: s.teamMembers,
        team_member_translations: s.teamMemberTranslations,
        team_member_labels: s.teamMemberLabels,
        client_logos: s.clientLogos,
        case_studies: s.caseStudies,
        case_study_translations: s.caseStudyTranslations,
        case_study_services: s.caseStudyServices,
        case_study_labels: s.caseStudyLabels,
        case_study_gallery: s.caseStudyGallery,
        posts: s.posts,
        post_translations: s.postTranslations,
        post_services: s.postServices,
        post_media_refs: s.postMediaRefs,
        fixed_page_translations: s.fixedPageTranslations,
        media: s.media,
        media_translations: s.mediaTranslations,
        redirects: s.redirects,
      };
      const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), schema: "bloodline-content-v1" };
      for (const [name, table] of Object.entries(tables)) out[name] = await db.select().from(table);
      const [settings] = await db.select().from(s.siteSettings).where(eq(s.siteSettings.id, 1));
      if (settings) {
        const { contactRecipients: _r, ...rest } = settings;
        out.site_settings = rest;
      }
      await audit(db, { userId: req.auth!.user.id, action: "export", entityType: "content", entityId: null, details: { tables: Object.keys(tables).length + 1 } });
      res.set("Content-Disposition", `attachment; filename="content-${new Date().toISOString().slice(0, 10)}.json"`).json(out);
    }),
  );

  add(
    "get",
    "/admin/audit",
    "admin",
    handle(async (req, res) => {
      const q = parse(auditQuery, req.query);
      const a = schema.auditLog;
      const conds: SQL[] = [];
      if (q.userId) conds.push(eq(a.userId, q.userId));
      if (q.entityType) conds.push(eq(a.entityType, q.entityType));
      if (q.from) conds.push(gte(a.at, dayStart(q.from)));
      if (q.to) conds.push(lt(a.at, dayEnd(q.to)));
      const where = conds.length ? and(...conds) : undefined;
      const [total] = await db.select({ n: count() }).from(a).where(where);
      const rows = await db
        .select({ id: a.id, at: a.at, userId: a.userId, userName: u.name, action: a.action, entityType: a.entityType, entityId: a.entityId, details: a.details })
        .from(a)
        .leftJoin(u, eq(u.id, a.userId))
        .where(where)
        .orderBy(desc(a.at), desc(a.id))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize);
      res.json({ items: rows.map((r) => ({ ...r, at: r.at.toISOString() })), total: Number(total?.n ?? 0), page: q.page, pageSize: q.pageSize });
    }),
  );
}
