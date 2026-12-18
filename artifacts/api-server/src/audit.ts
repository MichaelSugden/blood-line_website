import { schema } from "@workspace/db";
import type { Database } from "@workspace/db";

type Writer = Pick<Database, "insert">;

export type AuditAction =
  | "create"
  | "update"
  | "publish"
  | "unpublish"
  | "archive"
  | "delete"
  | "login"
  | "login_failed"
  | "logout"
  | "invite"
  | "role_change"
  | "password_reset"
  | "export";

// One row per write (data-model.md 4.17): field names in details, never values or passwords.
export async function audit(
  db: Writer,
  entry: { userId: string | null; action: AuditAction; entityType?: string | null; entityId?: string | null; details?: Record<string, unknown> },
): Promise<void> {
  await db.insert(schema.auditLog).values({
    userId: entry.userId,
    action: entry.action,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId ?? null,
    details: entry.details ?? {},
  });
}
