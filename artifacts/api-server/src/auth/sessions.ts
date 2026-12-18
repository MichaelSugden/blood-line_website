import { createHash, randomBytes } from "node:crypto";
import { type Database, schema } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { SessionUser, UserRole } from "../deps";

// Server side sessions (auth-and-roles.md section 4).
export const SESSION_COOKIE = "__Host-bl_session";
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_MS = 12 * 60 * 60 * 1000;
export const SEEN_EVERY_MS = 60 * 1000;

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export const sessionCookie = (token: string) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_ABSOLUTE_MS / 1000}`;
export const clearedSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

type Db = Pick<Database, "insert" | "select" | "update" | "delete">;

export async function createSession(db: Db, userId: string, meta: { ipHash: string | null; userAgent: string | undefined }, now = new Date()) {
  const token = newToken();
  const [row] = await db
    .insert(schema.sessions)
    .values({
      userId,
      tokenHash: sha256Hex(token),
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
      absoluteExpiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS),
      ipHash: meta.ipHash,
      userAgent: meta.userAgent ? meta.userAgent.slice(0, 200) : null,
    })
    .returning({ id: schema.sessions.id });
  return { token, id: row!.id };
}

export type LoadedSession = { user: SessionUser; sessionId: string };

// Looks up the cookie token; an expired session, a disabled user or a password changed after sign in ends the session.
export async function loadSession(db: Db, token: string | undefined, now = new Date()): Promise<LoadedSession | null> {
  if (!token || !TOKEN_SHAPE.test(token)) return null;
  const [row] = await db
    .select({ s: schema.sessions, u: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(eq(schema.sessions.tokenHash, sha256Hex(token)));
  if (!row) return null;
  const { s, u } = row;
  const valid =
    s.idleExpiresAt > now &&
    s.absoluteExpiresAt > now &&
    u.status === "active" &&
    !(u.passwordChangedAt && u.passwordChangedAt > s.createdAt);
  if (!valid) {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, s.id));
    return null;
  }
  if (now.getTime() - s.lastSeenAt.getTime() >= SEEN_EVERY_MS) {
    await db
      .update(schema.sessions)
      .set({ lastSeenAt: now, idleExpiresAt: new Date(now.getTime() + SESSION_IDLE_MS) })
      .where(eq(schema.sessions.id, s.id));
  }
  return { user: { id: u.id, email: u.email, name: u.name, role: u.role as UserRole }, sessionId: s.id };
}
