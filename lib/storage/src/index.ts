import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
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
  }
}

// Chooses the back end: Replit App Storage on a deployment or with STORAGE_BACKEND=replit, else the local folder.
export function createStorage(env: MediaEnv = (process.env.MEDIA_ENV as MediaEnv) || "dev"): Storage {
  if (env !== "dev" && env !== "prod") throw new StorageGuardError(`MEDIA_ENV must be dev or prod, not ${env}`);
  if (process.env.REPLIT_DEPLOYMENT || process.env.STORAGE_BACKEND === "replit") {
    // The App Storage back end is built with the upload pipeline (B6) and verified in spike S7.
    throw new StorageGuardError("the Replit App Storage back end is not built yet (batch B6, spike S7)");
  }
  // MEDIA_LOCAL_ROOT points proof runs at a scratch folder.
  return process.env.MEDIA_LOCAL_ROOT ? new LocalStorage(env, process.env.MEDIA_LOCAL_ROOT) : new LocalStorage(env);
}

export const mediaUrl = (key: string) => `/media/${key}`;
