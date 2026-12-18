import express, { type Router } from "express";

export * from "./contact/index";

// JSON API mounted by the site server at /api (ruling R1).
export function createApiRouter(): Router {
  const router = express.Router();

  router.get("/healthz", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ status: "ok" });
  });

  // Unknown API paths answer JSON, never the HTML 404 page.
  router.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  return router;
}
