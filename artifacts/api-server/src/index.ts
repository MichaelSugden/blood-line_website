import express, { type Request, type Router } from "express";
import { registerContentRoutes } from "./admin/content";
import { registerDashboardRoutes } from "./admin/dashboard";
import { registerMediaRoutes } from "./admin/media";
import { registerRedirectRoutes } from "./admin/redirects";
import { registerSiteRoutes } from "./admin/site";
import { registerSubmissionRoutes } from "./admin/submissions";
import { registerUserRoutes } from "./admin/users";
import { registerAuthRoutes } from "./auth/routes";
import type { ApiDeps } from "./deps";
import { csrfGuard } from "./guard";
import { ApiError, apiErrorHandler, handle } from "./http";
import { claimJob, cleanup } from "./jobs";
import { routeAdder } from "./routes";

export * from "./contact/index";
export * from "./deps";
export { type Access, isAccessHandler, XRW_VALUE } from "./guard";
export { listRoutes, type RouteInfo } from "./routes";
export { hashPassword, passwordProblem, SCRYPT, verifyPassword } from "./auth/password";
export { loadSession, readCookie } from "./auth/sessions";
export { createSession, SESSION_COOKIE, SESSION_IDLE_MS, SESSION_ABSOLUTE_MS, sessionCookie, sha256Hex } from "./auth/sessions";
export { TOKEN_TTL_MS } from "./auth/tokens";
export { LOGIN_LIMITS } from "./auth/limits";
export { csvCell, submissionsCsv } from "./admin/submissions";
export { publishProblems, loadRecord } from "./admin/content";
export { TYPES } from "./admin/content-types";
export { cleanup, claimJob } from "./jobs";

// Multipart routes: the upload and the replace of a media file (a route pattern such as "/admin/media/:id/replace" matches too).
export const isUploadRoute = (method: string, path: string) => method.toUpperCase() === "POST" && /^\/admin\/media(?:\/[^/]+\/replace)?$/.test(path);
const isUpload = (req: Request) => isUploadRoute(req.method, req.path);

// JSON API mounted by the site server at /api (ruling R1): auth, admin content, media, settings, redirects,
// submissions, users, export and audit.
export function createApiRouter(deps: ApiDeps): Router {
  const router = express.Router();
  const add = routeAdder(router, deps);

  // Admin and API answers are never stored by a browser or a proxy (api-design.md section 1).
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.use(csrfGuard(deps, isUpload));
  router.use(express.json({ limit: "100kb", strict: true, type: "application/json" }));

  // Jobs also run from admin traffic, at most once per interval (api-design.md section 6: Autoscale may not run timers).
  let lastLook = 0;
  router.use("/admin", (_req, _res, next) => {
    const now = Date.now();
    if (now - lastLook > 60_000) {
      lastLook = now;
      void runJobs(deps).catch((err: unknown) => deps.logger.error({ err }, "background job failed"));
    }
    next();
  });

  add(
    "get",
    "/healthz",
    "public",
    handle(async (_req, res) => {
      res.json({ status: "ok" });
    }),
  );
  registerAuthRoutes(add, deps);
  registerDashboardRoutes(add, deps);
  registerContentRoutes(add, deps);
  registerMediaRoutes(add, deps);
  registerSiteRoutes(add, deps);
  registerRedirectRoutes(add, deps);
  registerSubmissionRoutes(add, deps);
  registerUserRoutes(add, deps);

  // Unknown API paths answer JSON, never the HTML 404 page.
  router.use((_req, _res, next) => next(new ApiError(404, "not_found", "no such API route")));
  router.use(apiErrorHandler);
  return router;
}

export async function runJobs(deps: ApiDeps): Promise<void> {
  if (await claimJob(deps.db, "cleanup", 86_400)) {
    const counts = await cleanup(deps.db);
    deps.logger.info({ event: "cleanup", ...counts }, "daily cleanup");
  }
  if (await claimJob(deps.db, "mail-sweep", 300)) {
    const c = await deps.contact.sweep();
    if (c.sent + c.retry + c.failed) deps.logger.info({ event: "contact-mail-sweep", ...c }, "contact notification retries");
  }
}
