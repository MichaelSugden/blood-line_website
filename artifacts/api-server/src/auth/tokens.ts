import { randomUUID } from "node:crypto";
import { type Database, schema } from "@workspace/db";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { ApiDeps } from "../deps";
import { newToken, sha256Hex } from "./sessions";

// Invitation and reset tokens (auth-and-roles.md section 7): 32 random bytes, only the SHA-256 stored, single use.
export type TokenPurpose = "invite" | "password_reset";
export const TOKEN_TTL_MS: Record<TokenPurpose, number> = { invite: 72 * 60 * 60 * 1000, password_reset: 60 * 60 * 1000 };
const SHAPE = /^[A-Za-z0-9_-]{43}$/;

type Db = Pick<Database, "insert" | "select" | "update">;

// A new token cancels older unused ones of the same purpose (section 7, step 5).
export async function issueAuthToken(db: Db, userId: string, purpose: TokenPurpose, createdBy: string | null, now = new Date()): Promise<string> {
  await db
    .update(schema.authTokens)
    .set({ usedAt: now })
    .where(and(eq(schema.authTokens.userId, userId), eq(schema.authTokens.purpose, purpose), isNull(schema.authTokens.usedAt)));
  const token = newToken();
  await db.insert(schema.authTokens).values({ userId, purpose, tokenHash: sha256Hex(token), expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]), createdBy });
  return token;
}

export type ValidToken = { id: string; purpose: TokenPurpose; userId: string; email: string; name: string };

// Unused, unexpired, and the user is in the state the purpose needs (invited for an invitation, active for a reset).
export async function findValidToken(db: Db, token: string | undefined, now = new Date()): Promise<ValidToken | null> {
  if (!token || !SHAPE.test(token)) return null;
  const [row] = await db
    .select({ t: schema.authTokens, u: schema.users })
    .from(schema.authTokens)
    .innerJoin(schema.users, eq(schema.users.id, schema.authTokens.userId))
    .where(and(eq(schema.authTokens.tokenHash, sha256Hex(token)), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, now)));
  if (!row) return null;
  const want = row.t.purpose === "invite" ? "invited" : "active";
  if (row.u.status !== want) return null;
  return { id: row.t.id, purpose: row.t.purpose, userId: row.u.id, email: row.u.email, name: row.u.name };
}

// Marks the token used; false when another request used it first.
export async function consumeToken(db: Db, id: string, now = new Date()): Promise<boolean> {
  const used = await db
    .update(schema.authTokens)
    .set({ usedAt: now })
    .where(and(eq(schema.authTokens.id, id), isNull(schema.authTokens.usedAt)))
    .returning({ id: schema.authTokens.id });
  return used.length === 1;
}

const LINK_PATH: Record<TokenPurpose, string> = { invite: "/admin/accept-invite", password_reset: "/admin/reset" };
export const authLink = (siteUrl: string, purpose: TokenPurpose, token: string) => `${siteUrl}${LINK_PATH[purpose]}?token=${token}`;

const SUBJECT: Record<TokenPurpose, string> = {
  invite: "Your invitation to the Bloodline website admin",
  password_reset: "Reset your Bloodline website admin password",
};
const BODY: Record<TokenPurpose, (link: string) => string> = {
  invite: (link) => `You have been invited to the Bloodline website admin.\n\nSet your name and password here (valid for 72 hours):\n${link}\n`,
  password_reset: (link) => `A password reset was requested for your Bloodline website admin account.\n\nChoose a new password here (valid for 1 hour):\n${link}\n\nIf you did not ask for this, you can ignore this message.\n`,
};

// Sends the link by mail. With the log provider (no mail configured) the link is also written to the server log at
// info level, so the developer can pass it on; the log never carries a password.
export async function sendAuthLink(deps: ApiDeps, to: { userId: string; email: string }, purpose: TokenPurpose, link: string): Promise<void> {
  if (deps.mail.provider.name === "log") deps.logger.info({ event: "auth-link", purpose, userId: to.userId, link }, "auth link (mail provider is log)");
  const domain = deps.mail.from.address.split("@")[1] ?? "bloodline.invalid";
  const result = await deps.mail.provider
    .send({ from: deps.mail.from, to: [to.email], subject: SUBJECT[purpose], text: BODY[purpose](link), messageId: `<${randomUUID()}@${domain}>`, date: new Date() })
    .catch((error: unknown) => ({ ok: false as const, code: (error as Error).name }));
  if (!result.ok) deps.logger.warn({ event: "auth-link", purpose, userId: to.userId, outcome: result.code }, "auth link mail not sent");
}
