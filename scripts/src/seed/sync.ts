import type { Database } from "@workspace/db";
import { and, eq, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

// Insert-or-update helpers that count what they do, so a second run can prove it changed nothing.

export type Counts = { inserted: number; updated: number; deleted: number; unchanged: number; kept: number };
type Row = Record<string, unknown>;
// Drizzle's transaction and database share the query API used here.
export type Db = Pick<Database, "select" | "insert" | "update" | "delete">;

function normalise(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v === undefined) return null;
  if (Array.isArray(v)) return v.map(normalise);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, normalise((v as Row)[k])]),
    );
  }
  return v;
}

export const same = (a: unknown, b: unknown) => JSON.stringify(normalise(a)) === JSON.stringify(normalise(b));

export class Sync {
  readonly counts = new Map<string, Counts>();
  constructor(readonly db: Db) {}

  count(table: string, kind: keyof Counts, n = 1) {
    const c = this.counts.get(table) ?? { inserted: 0, updated: 0, deleted: 0, unchanged: 0, kept: 0 };
    c[kind] += n;
    this.counts.set(table, c);
  }

  get changes(): number {
    let n = 0;
    for (const c of this.counts.values()) n += c.inserted + c.updated + c.deleted;
    return n;
  }

  // One row matched by `where`. A locked row (edited in the admin, version above 1) is never overwritten.
  async row<T extends PgTable>(
    table: T,
    name: string,
    whereClause: SQL | undefined,
    values: Row,
    opts: { locked?: (existing: Row) => boolean } = {},
  ): Promise<Row> {
    if (!whereClause) throw new Error(`${name}: no match condition`);
    const where = whereClause;
    const found = (await this.db.select().from(table as PgTable).where(where)) as Row[];
    if (found.length > 1) throw new Error(`${name}: ${found.length} rows match one seed record`);
    const existing = found[0];
    if (!existing) {
      const [inserted] = (await this.db.insert(table).values(values as never).returning()) as Row[];
      this.count(name, "inserted");
      return inserted!;
    }
    const changed = Object.keys(values).filter((k) => !same(existing[k], values[k]));
    if (changed.length === 0) {
      this.count(name, "unchanged");
      return existing;
    }
    if (opts.locked?.(existing)) {
      this.count(name, "kept");
      return existing;
    }
    const set = Object.fromEntries(changed.map((k) => [k, values[k]]));
    const [updated] = (await this.db.update(table).set(set as never).where(where).returning()) as Row[];
    this.count(name, "updated");
    return updated!;
  }

  // The full set of child rows for one owner (join tables): missing rows inserted, changed updated, extra deleted.
  async set<T extends PgTable>(
    table: T,
    name: string,
    ownerColumn: keyof T["_"]["columns"] & string,
    ownerId: string,
    rows: Row[],
    keyColumns: string[],
    locked = false,
  ): Promise<void> {
    const owner = (table as unknown as Record<string, Parameters<typeof eq>[0]>)[ownerColumn]!;
    const existing = (await this.db.select().from(table as PgTable).where(eq(owner, ownerId))) as Row[];
    const keyOf = (r: Row) => keyColumns.map((k) => String(r[k])).join("|");
    const wanted = new Map(rows.map((r) => [keyOf({ [ownerColumn]: ownerId, ...r }), { [ownerColumn]: ownerId, ...r }]));
    const have = new Map(existing.map((r) => [keyOf(r), r]));
    const column = (k: string) => (table as unknown as Record<string, Parameters<typeof eq>[0]>)[k]!;
    const match = (r: Row) => and(...[ownerColumn, ...keyColumns.filter((k) => k !== ownerColumn)].map((k) => eq(column(k), r[k])));
    for (const [key, row] of wanted) {
      const current = have.get(key);
      if (!current) {
        if (locked) this.count(name, "kept");
        else {
          await this.db.insert(table).values(row as never);
          this.count(name, "inserted");
        }
        continue;
      }
      const changed = Object.keys(row).filter((k) => !same(current[k], row[k]));
      if (changed.length === 0) this.count(name, "unchanged");
      else if (locked) this.count(name, "kept");
      else {
        await this.db.update(table).set(Object.fromEntries(changed.map((k) => [k, row[k]])) as never).where(match(row));
        this.count(name, "updated");
      }
    }
    for (const [key, row] of have) {
      if (wanted.has(key)) continue;
      if (locked) this.count(name, "kept");
      else {
        await this.db.delete(table).where(match(row));
        this.count(name, "deleted");
      }
    }
  }
}

// Rows an editor has changed in the admin carry version 2 or more; the seed leaves them alone.
export const editedInAdmin = (row: Row) => typeof row.version === "number" && row.version > 1;
