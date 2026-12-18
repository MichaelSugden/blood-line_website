import { mkdir, readFile, rm, rmdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { findRepoRoot } from "@workspace/db";

// Media storage adapter (ruling R3). Keys look like `<env>/media/<media id>/<hash>-<width>.<ext>`; every write and
// delete is refused outside the adapter's own environment prefix, so a development run cannot touch production files.

export type MediaEnv = "dev" | "prod";

export interface Storage {
  readonly env: MediaEnv;
  readonly backend: string;
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | undefined>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
}

export class StorageGuardError extends Error {}

const KEY = /^(dev|prod)\/media\/[0-9a-f-]{36}\/[0-9a-f]{16}-(original|\d{2,5})\.(avif|webp|jpeg|png|svg|gif)$/;

export function mediaKey(env: MediaEnv, mediaId: string, hash: string, width: number | "original", ext: string): string {
  return `${env}/media/${mediaId}/${hash.slice(0, 16)}-${width}.${ext}`;
}

function guard(env: MediaEnv, key: string, write: boolean): void {
  if (!KEY.test(key)) throw new StorageGuardError(`not a media key: ${key}`);
  if (write && !key.startsWith(`${env}/`)) throw new StorageGuardError(`refused: ${key} is outside the ${env}/ prefix`);
}

// Local folder back end for development: files under <repo>/.data/media/.
export class LocalStorage implements Storage {
  readonly backend = "local";
  constructor(
    readonly env: MediaEnv,
    readonly root = path.join(findRepoRoot() ?? ".", ".data", "media"),
  ) {}
  private file(key: string) {
    return path.join(this.root, ...key.split("/"));
  }
  async put(key: string, bytes: Uint8Array) {
    guard(this.env, key, true);
    await mkdir(path.dirname(this.file(key)), { recursive: true });
    await writeFile(this.file(key), bytes);
  }
  async get(key: string) {
    guard(this.env, key, false);
    try {
      return new Uint8Array(await readFile(this.file(key)));
    } catch {
      return undefined;
    }
  }
  async exists(key: string) {
    guard(this.env, key, false);
    return stat(this.file(key)).then(
      () => true,
      () => false,
    );
  }
  async delete(key: string) {
    guard(this.env, key, true);
    await rm(this.file(key), { force: true });
    // The folder of a deleted media id goes too once it is empty.
    await rmdir(path.dirname(this.file(key))).catch(() => {});
  }
}

// Minimal surface of the @replit/object-storage client used here (results are { ok, value } or { ok: false, error }).
type ReplitResult<T> = { ok: true; value: T } | { ok: false; error: { message?: string; statusCode?: number } | string };
type ReplitClient = {
  uploadFromBytes(name: string, contents: Buffer): Promise<ReplitResult<null>>;
  downloadAsBytes(name: string): Promise<ReplitResult<[Buffer]>>;
  exists(name: string): Promise<ReplitResult<boolean>>;
  delete(name: string, options?: { ignoreNotFound?: boolean }): Promise<ReplitResult<null>>;
};

const failure = (r: { error: { message?: string } | string }) => (typeof r.error === "string" ? r.error : (r.error?.message ?? "unknown error"));

// Replit App Storage back end (ruling R3). Unverified until spike S7: it has only been type checked, never run against
// a bucket. The client is loaded on first use, so local runs never load the SDK.
export class ReplitStorage implements Storage {
  readonly backend = "replit";
  private client?: Promise<ReplitClient>;
  constructor(
    readonly env: MediaEnv,
    private readonly bucketId = process.env.REPLIT_BUCKET_ID?.trim() || undefined,
  ) {}
  private connect(): Promise<ReplitClient> {
    this.client ??= import("@replit/object-storage").then((m) => new m.Client(this.bucketId ? { bucketId: this.bucketId } : undefined) as unknown as ReplitClient);
    return this.client;
  }
  async put(key: string, bytes: Uint8Array) {
    guard(this.env, key, true);
    const r = await (await this.connect()).uploadFromBytes(key, Buffer.from(bytes));
    if (!r.ok) throw new Error(`app storage upload failed: ${failure(r)}`);
  }
  async get(key: string) {
    guard(this.env, key, false);
    const c = await this.connect();
    const found = await c.exists(key);
    if (!found.ok) throw new Error(`app storage lookup failed: ${failure(found)}`);
    if (!found.value) return undefined;
    const r = await c.downloadAsBytes(key);
    if (!r.ok) throw new Error(`app storage download failed: ${failure(r)}`);
    return new Uint8Array(r.value[0]);
  }
  async exists(key: string) {
    guard(this.env, key, false);
    const r = await (await this.connect()).exists(key);
    if (!r.ok) throw new Error(`app storage lookup failed: ${failure(r)}`);
    return r.value;
  }
  async delete(key: string) {
    guard(this.env, key, true);
    const r = await (await this.connect()).delete(key, { ignoreNotFound: true });
    if (!r.ok) throw new Error(`app storage delete failed: ${failure(r)}`);
  }
}

// Chooses the back end: Replit App Storage on a deployment or with STORAGE_BACKEND=replit, else the local folder. A
// deployment defaults to the prod/ prefix and never uses the local folder (published file systems do not keep data).
export function createStorage(env: MediaEnv = (process.env.MEDIA_ENV as MediaEnv) || (process.env.REPLIT_DEPLOYMENT ? "prod" : "dev")): Storage {
  if (env !== "dev" && env !== "prod") throw new StorageGuardError(`MEDIA_ENV must be dev or prod, not ${env}`);
  const backend = process.env.STORAGE_BACKEND?.trim() || "";
  if (!["", "local", "replit"].includes(backend)) throw new StorageGuardError(`STORAGE_BACKEND must be local or replit, not ${backend}`);
  if (process.env.REPLIT_DEPLOYMENT && backend === "local") throw new StorageGuardError("STORAGE_BACKEND=local is refused on a Replit deployment");
  if (backend === "replit" || process.env.REPLIT_DEPLOYMENT) return new ReplitStorage(env);
  // MEDIA_LOCAL_ROOT points proof runs at a scratch folder.
  return process.env.MEDIA_LOCAL_ROOT ? new LocalStorage(env, process.env.MEDIA_LOCAL_ROOT) : new LocalStorage(env);
}

export const mediaUrl = (key: string) => `/media/${key}`;
