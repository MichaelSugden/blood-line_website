// Clean-up for the checks that write to the database (check:admin-api and check:admin-ui; never run them against
// production). Steps are registered before anything is created and run once: at the normal end, on an error, or on
// SIGINT, SIGTERM or SIGHUP. Test accounts carry a fixed prefix and the process id of their run, so the next run can
// find and delete the accounts of a run that was killed before its clean-up.
import { AsyncLocalStorage } from "node:async_hooks";
import { closeDb, getDb, schema } from "@workspace/db";
import { inArray, like, or } from "drizzle-orm";

export const ACCOUNT_PREFIX = "blcheck-";
type Check = "api" | "ui";

// blcheck-<check>-<pid>-<run>-<who>@example.com
export const accountEmail = (check: Check, run: string, who: string) => `${ACCOUNT_PREFIX}${check}-${process.pid}-${run}-${who}@example.com`;
export const accountPattern = (check: Check, run: string) => `${ACCOUNT_PREFIX}${check}-${process.pid}-${run}-%`;

const STEP_TIMEOUT = 60_000;
const withTimeout = <T>(p: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no answer in ${ms / 1000} s`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e: unknown) => (clearTimeout(t), reject(e)),
    );
  });

const open = new Set<Cleanup>();
let stopping = false;
// Set while clean-up code runs, so its own requests still go out after a stop signal.
const cleaning = new AsyncLocalStorage<boolean>();
const inflight = new Set<Promise<unknown>>();

// True once a stop signal arrived: no new run may start and nothing new may be created.
export const isStopping = () => stopping;
export function assertRunning(what: string): void {
  if (stopping && !cleaning.getStore()) throw new Error(`stopping, ${what} not created`);
}

// Wraps every request or write of a run: refused after a stop signal (clean-up excepted), and awaited by the signal
// handler before the clean-up starts, so nothing the run sent lands after it.
export function track<T>(start: () => Promise<T>): Promise<T> {
  if (stopping && !cleaning.getStore()) return Promise.reject(new Error("stopping, request not sent"));
  // Promise.resolve runs a lazy query builder once; awaiting the builder itself again would run it twice.
  const p = Promise.resolve(start());
  if (!cleaning.getStore()) {
    inflight.add(p);
    p.then(
      () => inflight.delete(p),
      () => inflight.delete(p),
    );
  }
  return p;
}

// One run's clean-up: the step added last runs first; a failing step is logged and the rest still run.
export class Cleanup {
  private steps: { name: string; fn: () => Promise<unknown> }[] = [];
  private done: Promise<void> | null = null;

  constructor() {
    open.add(this);
  }

  add(name: string, fn: () => Promise<unknown>): void {
    this.steps.unshift({ name, fn });
  }

  run(): Promise<void> {
    this.done ??= cleaning.run(true, async () => {
      for (const s of this.steps) {
        try {
          await withTimeout(s.fn(), STEP_TIMEOUT);
        } catch (e) {
          console.log(`WARN | clean-up step "${s.name}" failed: ${(e as Error).message.split("\n")[0]}`);
        }
      }
      open.delete(this);
    });
    return this.done;
  }
}

// On a stop signal: wait for the requests in flight (at most 30 s), run every open clean-up, close the database and exit
// with the usual code (128 + signal number).
export function installStopHandlers(): void {
  const codes: [NodeJS.Signals, number][] = [
    ["SIGINT", 130],
    ["SIGTERM", 143],
    ["SIGHUP", 129],
  ];
  for (const [sig, code] of codes) {
    process.on(sig, () => {
      if (stopping) return;
      stopping = true;
      console.log(`STOPPED | ${sig} | removing what this run created`);
      setTimeout(() => {
        console.log("ERROR | clean-up did not finish in 120 s");
        process.exit(code);
      }, 120_000).unref();
      void (async () => {
        await withTimeout(Promise.allSettled([...inflight]), 30_000).catch(() => console.log(`WARN | ${inflight.size} requests still open after 30 s`));
        for (const c of [...open].reverse()) await c.run();
        await closeDb().catch(() => undefined);
        console.log(`STOPPED | clean-up done, exit ${code}`);
        process.exit(code);
      })();
    });
  }
}

const alive = (pid: number) => {
  if (pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

// Accounts in the format used before the prefix existed: check-<run>-<who>@ and check-ui-<run>-<engine>-<who>@.
const LEGACY = /^check-(?:ui-)?[0-9a-f]{6,8}-[a-z0-9-]+@example\.com$/;
const CURRENT = /^blcheck-(?:ui-(\d+)-([0-9a-f]+-[a-z]{2})|api-(\d+)-([0-9a-f]+))-[a-z0-9]+@example\.com$/;

// Deletes test accounts (and their redirect rows) left by runs whose process is gone; accounts of a running run stay.
export async function sweepLeftovers(): Promise<{ removed: string[]; kept: string[] }> {
  const db = getDb();
  const rows = await db
    .select({ id: schema.users.id, email: schema.users.email })
    .from(schema.users)
    .where(or(like(schema.users.email, `${ACCOUNT_PREFIX}%`), like(schema.users.email, "check-%@example.com")));
  const removed: { id: string; email: string }[] = [];
  const kept: string[] = [];
  const runs = new Set<string>();
  for (const r of rows) {
    const m = CURRENT.exec(r.email);
    if (m && !alive(Number(m[1] ?? m[3]))) {
      removed.push(r);
      runs.add(m[1] ? `/check-ui-${m[2]}` : `/check-${m[4]}`);
    } else if (!m && LEGACY.test(r.email)) removed.push(r);
    else kept.push(r.email);
  }
  if (removed.length) await db.delete(schema.users).where(inArray(schema.users.id, removed.map((r) => r.id)));
  for (const prefix of runs) {
    await db.delete(schema.redirects).where(like(schema.redirects.fromPath, `${prefix}%`));
    await db.delete(schema.redirects).where(like(schema.redirects.toPath, `${prefix}%`));
  }
  if (removed.length || kept.length) console.log(`info | leftover test accounts: ${removed.length} removed, ${kept.length} of running runs kept`);
  return { removed: removed.map((r) => r.email), kept };
}
