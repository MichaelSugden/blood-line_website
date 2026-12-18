import { acceptInviteBody, changePasswordBody, loginBody, requestResetBody, resetPasswordBody } from "@workspace/api-zod";
import { schema } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import type { Request, Response } from "express";
import { audit } from "../audit";
import { hitRateLimit } from "../contact/rate-limit";
import { ipHash } from "../contact/security";
import type { ApiDeps } from "../deps";
import { requestIpHash } from "../guard";
import { ApiError, handle, idParam, parse } from "../http";
import type { AddRoute } from "../routes";
import { clearKey, LOGIN_LIMITS, lockedFor, recordFailure } from "./limits";
import { dummyHash, hashPassword, passwordProblem, verifyPassword } from "./password";
import { clearedSessionCookie, createSession, readCookie, SESSION_COOKIE, sessionCookie, sha256Hex } from "./sessions";
import { authLink, consumeToken, findValidToken, issueAuthToken, sendAuthLink } from "./tokens";

const WRONG = "email or password is wrong";
const RESET_LIMITS = { email: 3, ip: 10, windowSec: 3600 } as const;
const TOKEN_LIMIT = { ip: 20, windowSec: 900 } as const;

const normEmail = (s: string) => s.trim().toLowerCase();
const tooMany = (retryAfterSec: number) => new ApiError(429, "rate_limited", "too many attempts, try again later", undefined, { retryAfterSec });

// Shared by every route that looks at a token (section 6, "Invite token checks").
async function tokenRateLimit(deps: ApiDeps, req: Request) {
  const r = await hitRateLimit(deps.db, `token:ip:${requestIpHash(deps, req)}`, TOKEN_LIMIT.ip, TOKEN_LIMIT.windowSec);
  if (!r.allowed) throw tooMany(r.retryAfterSec);
}

function passwordError(password: string, email: string) {
  const problem = passwordProblem(password, email);
  return problem ? new ApiError(422, "validation_failed", "the password does not meet the rules", { password: problem }) : null;
}

export function registerAuthRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;
  const meta = (req: Request) => ({ ipHash: requestIpHash(deps, req), userAgent: req.get("user-agent") });

  // Sign in with rotation: a session presented with the login is ended, and a new token is issued.
  add(
    "post",
    "/auth/login",
    "public",
    handle(async (req: Request, res: Response) => {
      const body = parse(loginBody, req.body);
      const email = normEmail(body.email);
      const emailHash = ipHash(deps.secret, `email:${email}`);
      const keys = { email: `login:email:${emailHash}`, ip: `login:ip:${requestIpHash(deps, req)}` };
      const locked = await lockedFor(db, [keys.email, keys.ip]);
      if (locked > 0) throw tooMany(locked);

      const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
      const check = await verifyPassword(body.password, user?.passwordHash ?? (await dummyHash()));
      if (!user || !check.ok || user.status !== "active") {
        await recordFailure(db, keys.email, LOGIN_LIMITS.email);
        await recordFailure(db, keys.ip, LOGIN_LIMITS.ip);
        await audit(db, { userId: null, action: "login_failed", entityType: "user", entityId: user?.id ?? null, details: { emailHash } });
        throw new ApiError(401, "unauthenticated", WRONG);
      }
      const presented = readCookie(req.headers.cookie, SESSION_COOKIE);
      const session = await db.transaction(async (tx) => {
        if (presented) await tx.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256Hex(presented)));
        if (check.needsRehash) await tx.update(schema.users).set({ passwordHash: await hashPassword(body.password) }).where(eq(schema.users.id, user.id));
        await tx.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
        const s = await createSession(tx, user.id, meta(req));
        await audit(tx, { userId: user.id, action: "login", entityType: "session", entityId: s.id, details: check.needsRehash ? { rehashed: true } : {} });
        return s;
      });
      await clearKey(db, keys.email);
      res.set("Set-Cookie", sessionCookie(session.token)).status(204).end();
    }),
  );

  add(
    "post",
    "/auth/logout",
    "session",
    handle(async (req, res) => {
      const auth = req.auth!;
      await db.transaction(async (tx) => {
        await tx.delete(schema.sessions).where(eq(schema.sessions.id, auth.sessionId));
        await audit(tx, { userId: auth.user.id, action: "logout", entityType: "session", entityId: auth.sessionId });
      });
      res.set("Set-Cookie", clearedSessionCookie()).status(204).end();
    }),
  );

  add(
    "get",
    "/auth/me",
    "session",
    handle(async (req, res) => {
      res.json(req.auth!.user);
    }),
  );

  add(
    "get",
    "/auth/token/:token",
    "public",
    handle(async (req, res) => {
      await tokenRateLimit(deps, req);
      const t = await findValidToken(db, (req.params as { token?: string }).token);
      if (!t) throw new ApiError(404, "not_found", "this link is not valid or has expired");
      res.json({ purpose: t.purpose, email: t.email });
    }),
  );

  add(
    "post",
    "/auth/accept-invite",
    "public",
    handle(async (req, res) => {
      await tokenRateLimit(deps, req);
      const body = parse(acceptInviteBody, req.body);
      const t = await findValidToken(db, body.token);
      if (!t || t.purpose !== "invite") throw new ApiError(404, "not_found", "this link is not valid or has expired");
      const bad = passwordError(body.password, t.email);
      if (bad) throw bad;
      const hash = await hashPassword(body.password);
      const session = await db.transaction(async (tx) => {
        if (!(await consumeToken(tx, t.id))) throw new ApiError(404, "not_found", "this link is not valid or has expired");
        await tx.update(schema.users).set({ name: body.name.trim(), passwordHash: hash, passwordChangedAt: new Date(), status: "active" }).where(eq(schema.users.id, t.userId));
        await audit(tx, { userId: t.userId, action: "update", entityType: "user", entityId: t.userId, details: { via: "invite", fields: ["name", "password", "status"] } });
        const s = await createSession(tx, t.userId, meta(req));
        await audit(tx, { userId: t.userId, action: "login", entityType: "session", entityId: s.id });
        return s;
      });
      res.set("Set-Cookie", sessionCookie(session.token)).status(204).end();
    }),
  );

  // Always 204, so the reply never tells whether an account exists (api-design.md section 4).
  add(
    "post",
    "/auth/request-reset",
    "public",
    handle(async (req, res) => {
      const body = parse(requestResetBody, req.body);
      const ipLimit = await hitRateLimit(db, `reset:ip:${requestIpHash(deps, req)}`, RESET_LIMITS.ip, RESET_LIMITS.windowSec);
      if (!ipLimit.allowed) throw tooMany(ipLimit.retryAfterSec);
      const email = normEmail(body.email);
      const emailLimit = await hitRateLimit(db, `reset:email:${ipHash(deps.secret, `email:${email}`)}`, RESET_LIMITS.email, RESET_LIMITS.windowSec);
      const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
      if (emailLimit.allowed && user && user.status === "active") {
        const token = await db.transaction(async (tx) => {
          const tk = await issueAuthToken(tx, user.id, "password_reset", null);
          await audit(tx, { userId: null, action: "password_reset", entityType: "user", entityId: user.id, details: { requested: true } });
          return tk;
        });
        await sendAuthLink(deps, { userId: user.id, email: user.email }, "password_reset", authLink(deps.siteUrl, "password_reset", token));
      }
      res.status(204).end();
    }),
  );

  add(
    "post",
    "/auth/reset-password",
    "public",
    handle(async (req, res) => {
      await tokenRateLimit(deps, req);
      const body = parse(resetPasswordBody, req.body);
      const t = await findValidToken(db, body.token);
      if (!t || t.purpose !== "password_reset") throw new ApiError(404, "not_found", "this link is not valid or has expired");
      const bad = passwordError(body.password, t.email);
      if (bad) throw bad;
      const hash = await hashPassword(body.password);
      await db.transaction(async (tx) => {
        if (!(await consumeToken(tx, t.id))) throw new ApiError(404, "not_found", "this link is not valid or has expired");
        await tx.update(schema.users).set({ passwordHash: hash, passwordChangedAt: new Date() }).where(eq(schema.users.id, t.userId));
        await tx.delete(schema.sessions).where(eq(schema.sessions.userId, t.userId));
        await audit(tx, { userId: t.userId, action: "password_reset", entityType: "user", entityId: t.userId, details: { fields: ["password"] } });
      });
      res.status(204).end();
    }),
  );

  // A changed password ends every session; the caller gets a fresh one.
  add(
    "post",
    "/auth/change-password",
    "session",
    handle(async (req, res) => {
      const auth = req.auth!;
      const body = parse(changePasswordBody, req.body);
      const emailKey = `login:email:${ipHash(deps.secret, `email:${auth.user.email}`)}`;
      const locked = await lockedFor(db, [emailKey]);
      if (locked > 0) throw tooMany(locked);
      const [user] = await db.select().from(schema.users).where(eq(schema.users.id, auth.user.id));
      const check = await verifyPassword(body.currentPassword, user?.passwordHash ?? (await dummyHash()));
      if (!check.ok) {
        await recordFailure(db, emailKey, LOGIN_LIMITS.email);
        throw new ApiError(401, "unauthenticated", "the current password is wrong");
      }
      const bad = passwordError(body.newPassword, auth.user.email);
      if (bad) throw bad;
      const hash = await hashPassword(body.newPassword);
      const session = await db.transaction(async (tx) => {
        await tx.update(schema.users).set({ passwordHash: hash, passwordChangedAt: new Date() }).where(eq(schema.users.id, auth.user.id));
        await tx.delete(schema.sessions).where(eq(schema.sessions.userId, auth.user.id));
        await audit(tx, { userId: auth.user.id, action: "update", entityType: "user", entityId: auth.user.id, details: { fields: ["password"] } });
        return createSession(tx, auth.user.id, meta(req));
      });
      res.set("Set-Cookie", sessionCookie(session.token)).status(204).end();
    }),
  );

  add(
    "get",
    "/auth/sessions",
    "session",
    handle(async (req, res) => {
      const auth = req.auth!;
      const rows = await db.select().from(schema.sessions).where(eq(schema.sessions.userId, auth.user.id)).orderBy(desc(schema.sessions.lastSeenAt));
      res.json({
        items: rows.map((s) => ({ id: s.id, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, userAgent: s.userAgent, current: s.id === auth.sessionId })),
      });
    }),
  );

  add(
    "delete",
    "/auth/sessions/:id",
    "session",
    handle(async (req, res) => {
      const auth = req.auth!;
      const id = idParam(req);
      const gone = await db.transaction(async (tx) => {
        const rows = await tx
          .delete(schema.sessions)
          .where(and(eq(schema.sessions.id, id), eq(schema.sessions.userId, auth.user.id)))
          .returning({ id: schema.sessions.id });
        if (rows.length) await audit(tx, { userId: auth.user.id, action: "logout", entityType: "session", entityId: id });
        return rows.length;
      });
      if (!gone) throw new ApiError(404, "not_found", "not found");
      if (id === auth.sessionId) res.set("Set-Cookie", clearedSessionCookie());
      res.status(204).end();
    }),
  );
}
