import type { RequestHandler, Router } from "express";
import type { ApiDeps } from "./deps";
import { type Access, isAccessHandler, requireAccess } from "./guard";

export type Method = "get" | "post" | "put" | "patch" | "delete";
export type AddRoute = (method: Method, path: string, level: Access, ...handlers: RequestHandler[]) => void;

// Registers a route with its access level as the first handler, so the level can be read back from the router.
export function routeAdder(router: Router, deps: ApiDeps): AddRoute {
  return (method, path, level, ...handlers) => {
    router[method](path, requireAccess(deps, level), ...handlers);
  };
}

export type RouteInfo = { method: string; path: string; access: Access | null };

type Layer = { route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] } };

// Every route on the router with the access level its first handler declares (null when none: unclassified).
export function listRoutes(router: Router): RouteInfo[] {
  const out: RouteInfo[] = [];
  for (const layer of (router as unknown as { stack: Layer[] }).stack) {
    const route = layer.route;
    if (!route) continue;
    const first = route.stack[0]?.handle;
    const access = isAccessHandler(first) ? first.access : null;
    for (const [m, on] of Object.entries(route.methods)) if (on && m !== "_all") out.push({ method: m.toUpperCase(), path: route.path, access });
  }
  return out;
}
