import type { ApiErrorAnswer, ApiErrorCode } from "@workspace/api-zod";

// Calls to the admin API (api-design.md section 1). State changes carry the CSRF header and a JSON body (DELETE too).
export const XRW = "bloodline-admin";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | "network",
    message: string,
    readonly fields: Record<string, string> = {},
    readonly body: ApiErrorAnswer | null = null,
  ) {
    super(message);
  }
}

type Options = { body?: unknown; form?: FormData; signal?: AbortSignal };

export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: BodyInit | undefined;
  if (method !== "GET") {
    headers["X-Requested-With"] = XRW;
    if (opts.form) body = opts.form;
    else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body ?? {});
    }
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body, credentials: "same-origin", signal: opts.signal });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiFailure(0, "network", "network");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const e = (json as ApiErrorAnswer | null)?.error;
    throw new ApiFailure(res.status, e?.code ?? "internal", e?.message ?? res.statusText, e?.fields ?? {}, json as ApiErrorAnswer | null);
  }
  return json as T;
}

export const qs = (params: Record<string, string | number | undefined | null | false>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
