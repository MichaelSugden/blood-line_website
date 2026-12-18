import { type CopyContent, copyContent, loadCopyDir } from "@workspace/content/copy";
import type { Database } from "@workspace/db";
import type { Storage } from "@workspace/storage";
import { sql } from "drizzle-orm";
import { type SeedReport, seedContent } from "./content";
import { copyDir } from "./paths";

// Seeded locales, English first (lib/i18n LOCALES).
export const SEED_LOCALES = ["en", "nl"] as const;

// Row floors after a seed (data-model.md section 8, plus the B2 tables). These are also the content tables.
export const FLOORS: Record<string, number> = {
  labels: 5,
  locations: 7,
  services: 6,
  case_studies: 7,
  team_members: 43,
  client_logos: 19,
  posts: 3,
  media: 35,
  redirects: 64,
  fixed_page_translations: 22,
  service_translations: 12,
  case_study_translations: 14,
  label_translations: 10,
  location_translations: 14,
  post_translations: 4,
  site_settings: 1,
};

// Separate from the migration lock, so a seed never blocks another instance's migrations check.
const SEED_LOCK_KEY = 728_301_458;

export function loadCopies(log: (line: string) => void = () => {}): CopyContent[] {
  return SEED_LOCALES.map((locale) => {
    const set = loadCopyDir(copyDir(locale), locale);
    log(`copy | ${set.lineCount} shipping lines parsed from docs/copy/${locale}`);
    return copyContent(set);
  });
}

export type SeedOnEmptyResult =
  | { seeded: true; report: SeedReport; seconds: number }
  | { seeded: false; filledTables: number; totalTables: number };

// Seeds once when every content table is empty (SEED_ON_EMPTY=1). The lock is held by the seed transaction itself,
// so a second instance waits, then finds the content and skips. Pass a connection without a query timeout
// (withDedicatedDb), or the wait for another instance's seed can time out.
export async function seedOnEmpty(db: Database, storage: Storage): Promise<SeedOnEmptyResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SEED_LOCK_KEY})`);
    const tables = Object.keys(FLOORS);
    let filled = 0;
    for (const t of tables) {
      const { rows } = await tx.execute(sql.raw(`select exists (select 1 from "${t}") as e`));
      if ((rows[0] as { e: boolean }).e) filled++;
    }
    if (filled > 0) return { seeded: false as const, filledTables: filled, totalTables: tables.length };
    const started = Date.now();
    const report = await seedContent(tx, storage, loadCopies());
    return { seeded: true as const, report, seconds: (Date.now() - started) / 1000 };
  });
}
