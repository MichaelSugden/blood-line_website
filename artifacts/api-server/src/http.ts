import type { ApiErrorCode } from "@workspace/api-zod";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { z } from "zod/v4";

// Error shape and helpers for the JSON API (api-design.md section 1).

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = () => new ApiError(404, "not_found", "not found");

// Zod issue paths as "en.slug" style keys, first issue per key.
export function issueFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    fields[key] ??= issue.code === "unrecognized_keys" ? `unknown: ${(issue as { keys?: string[] }).keys?.join(", ") ?? ""}` : issue.message;
  }
  return fields;
}

export function parse<T extends z.ZodType>(schema: T, value: unknown, status = 400): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError(status, "validation_failed", "the request does not match the expected shape", issueFields(r.error));
  return r.data;
}

// Async route handler: errors go to the API error handler.
export const handle =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A path id that is not a UUID is simply not found (no database cast error).
export function idParam(req: Request, name = "id"): string {
  const v = (req.params as Record<string, string | undefined>)[name];
  if (!v || !UUID.test(v)) throw notFound();
  return v.toLowerCase();
}

type PgError = { code?: string; constraint?: string; detail?: string; table?: string };

// Maps errors to the API error shape; unexpected ones are logged with the request id and answer 500 without detail.
export function toApiError(error: unknown, req: Request): ApiError {
  let e: ApiError;
  const status = (error as { status?: number; type?: string }).status;
  // The query builder wraps the database error; the code sits on its cause.
  const pg = ((error as { cause?: unknown }).cause ?? error) as PgError;
  if (error instanceof ApiError) e = error;
  else if (status === 413) e = new ApiError(413, "too_large", "the request body is too large");
  else if (status === 400 && (error as { type?: string }).type === "entity.parse.failed") e = new ApiError(400, "malformed", "the request body is not valid JSON");
  else if (status && status >= 400 && status < 500) e = new ApiError(400, "malformed", "the request could not be read");
  else if (pg.code === "23505") e = new ApiError(409, pg.constraint?.includes("slug") ? "slug_taken" : "conflict", "a record with this value exists", pg.constraint?.includes("slug") ? { slug: "taken" } : undefined);
  else if (pg.code === "23503" || pg.code === "23001") e = new ApiError(409, "still_referenced", "the record is referenced by other records");
  else {
    const r = req as Request & { log?: { error: (o: object, m: string) => void }; id?: unknown };
    r.log?.error({ err: error }, "api request failed");
    e = new ApiError(500, "internal", `unexpected error (request ${String(r.id ?? "")})`);
  }
  return e;
}

export function apiErrorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;
  const e = toApiError(error, req);
  if (e.status === 429 && e.extra?.retryAfterSec) res.set("Retry-After", String(e.extra.retryAfterSec));
  const { retryAfterSec: _r, ...extra } = e.extra ?? {};
  res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}) }, ...extra });
}
