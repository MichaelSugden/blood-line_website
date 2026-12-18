import type { NextFunction, Request, RequestHandler, Response } from "express";
import { loadSession, readCookie, SESSION_COOKIE } from "./auth/sessions";
import { clientIp, ipHash } from "./contact/security";
import type { ApiDeps } from "./deps";
import { ApiError } from "./http";

// Who may call a route (auth-and-roles.md section 2). Every route declares one; the route list test reads it from here.
export type Access = "public" | "session" | "editor" | "admin";
export type AccessHandler = RequestHandler & { access: Access };

export function requireAccess(deps: ApiDeps, level: Access): AccessHandler {
  const mw = ((req: Request, _res: Response, next: NextFunction) => {
    if (level === "public") return next();
    loadSession(deps.db, readCookie(req.headers.cookie, SESSION_COOKIE))
      .then((s) => {
        if (!s) throw new ApiError(401, "unauthenticated", "sign in first");
        if (level === "admin" && s.user.role !== "admin") throw new ApiError(403, "forbidden", "this action needs the Admin role");
        req.auth = s;
        next();
      })
      .catch(next);
  }) as AccessHandler;
  mw.access = level;
  return mw;
}

export const isAccessHandler = (fn: unknown): fn is AccessHandler =>
  typeof fn === "function" && typeof (fn as Partial<AccessHandler>).access === "string";

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export const XRW_VALUE = "bloodline-admin";

// CSRF defences on every state changing request (section 5): Origin allow list, the custom header, and a JSON body
// (multipart only on the media upload).
export function csrfGuard(deps: ApiDeps, isUpload: (req: Request) => boolean): RequestHandler {
  const origins = new Set(deps.allowedOrigins.map((o) => o.toLowerCase()));
  return function csrfCheck(req, _res, next) {
    if (!STATE_CHANGING.has(req.method)) return next();
    const origin = req.get("origin")?.toLowerCase();
    if (!origin || !origins.has(origin)) return next(new ApiError(403, "csrf_failed", "the request origin is not allowed"));
    if (req.get("x-requested-with") !== XRW_VALUE) return next(new ApiError(403, "csrf_failed", "the X-Requested-With header is missing"));
    const type = (req.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    const want = isUpload(req) ? "multipart/form-data" : "application/json";
    if (type !== want) return next(new ApiError(415, "unsupported_media_type", `Content-Type must be ${want}`));
    next();
  };
}

// HMAC of the client address (Nth X-Forwarded-For entry from the right), for rate limit keys and the sessions list.
export function requestIpHash(deps: ApiDeps, req: Request): string {
  const ip = clientIp(req.headers["x-forwarded-for"], req.socket.remoteAddress, deps.hops);
  return ipHash(deps.secret, ip ?? "unknown");
}
