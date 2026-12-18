import type { Database } from "@workspace/db";
import type { MailConfig } from "@workspace/mail";
import type { Storage } from "@workspace/storage";
import type { ContactService } from "./contact/service";

export type ApiLogger = {
  info: (obj: object, msg: string) => void;
  warn: (obj: object, msg: string) => void;
  error: (obj: object, msg: string) => void;
  debug: (obj: object, msg: string) => void;
};

// What the API router needs from the server that mounts it.
export type ApiDeps = {
  db: Database;
  secret: string;
  hops: number;
  logger: ApiLogger;
  mail: MailConfig;
  storage: Storage;
  contact: ContactService;
  // Canonical origin (SITE_URL); links in invitation and reset mail start with it.
  siteUrl: string;
  // Origins allowed on state changing requests (auth-and-roles.md section 5).
  allowedOrigins: string[];
};

export type UserRole = "admin" | "editor";
export type SessionUser = { id: string; email: string; name: string; role: UserRole };

declare global {
  namespace Express {
    interface Request {
      auth?: { user: SessionUser; sessionId: string };
    }
  }
}
