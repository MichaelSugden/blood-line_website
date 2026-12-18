#!/usr/bin/env bash
# Proves the seed and the content read check: seed twice (second run changes 0 rows), reads pass on the seeded data,
# and each planted defect fails. Uses its own in-memory PGlite on port 5436 and a scratch media folder.
set -u
cd "$(dirname "$0")/.."
ROOT="$(pwd)/.."

PORT=5436
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres"
export DATABASE_POOL_MAX=4
WORK="$(mktemp -d)"
export MEDIA_LOCAL_ROOT="$WORK/media"
LOG="$WORK/pg.log"
CASES=0
FAILED=0

"$ROOT/node_modules/.bin/pglite-server" --db=memory:// --host=127.0.0.1 --port="$PORT" --max-connections=8 >"$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -rf "$WORK"' EXIT

for _ in $(seq 1 60); do grep -q listening "$LOG" && break; sleep 0.5; done
grep -q listening "$LOG" || { echo "ERROR | proof database did not start"; exit 2; }

# Runs SQL; a planted defect that changes no row stops the proof, so a known-bad case is never silently empty.
sql() { (cd "$ROOT/lib/db" && node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query(process.argv[1])).then(r=>{if([].concat(r).some(x=>x.command!=="SELECT"&&x.rowCount===0)){console.error("a statement changed 0 rows");process.exit(3)}return c.end()},e=>{console.error(e.message);process.exit(1)})' "$1") || { echo "ERROR | planted change did not apply: $1"; exit 2; }; }
# Prints the first cell of a query.
val() { (cd "$ROOT/lib/db" && node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query(process.argv[1])).then(r=>{console.log(String(Object.values(r.rows[0]??{})[0]??""));return c.end()},e=>{console.error(e.message);process.exit(1)})' "$1"); }
seed() { perl -e 'alarm 400; exec @ARGV' "$ROOT/node_modules/.bin/tsx" src/seed.ts "$@" 2>&1; }
reads() { (cd "$ROOT/lib/content" && perl -e 'alarm 200; exec @ARGV' "$ROOT/node_modules/.bin/tsx" src/check-content.ts 2>&1); }

# expect <name> <wanted exit code> <text the output must contain> <command...>
expect() {
  CASES=$((CASES + 1))
  local name="$1" want="$2" text="$3" out code
  shift 3
  out="$("$@")"; code=$?
  if [ "$code" = "$want" ] && grep -qF -- "$text" <<<"$out"; then
    echo "ok   | $name (exit $code)"
  else
    echo "FAIL | $name (exit $code, wanted $want with \"$text\")"
    # The result lines plus every table row that changed, so a failure names its table.
    echo "$out" | grep -E "FAIL|changes|PASS|^[a-z_]+ \| ([1-9]|0 \| [1-9]|0 \| 0 \| [1-9])" | head -8
    FAILED=$((FAILED + 1))
  fi
  LAST="$out"
}

perl -e 'alarm 60; exec @ARGV' "$ROOT/node_modules/.bin/tsx" "$ROOT/lib/db/src/migrate-cli.ts" >/dev/null || { echo "ERROR | migrate failed"; exit 2; }

expect "reads fail on an empty database" 1 "FAIL | read |" reads
expect "first seed inserts" 0 "changes | 508 inserted, 0 updated, 0 deleted" seed
echo "$LAST" | sed -n '/^rows after seed/,/^note/p' | grep -v '^note' > "$WORK/rows-1.txt"
expect "second seed changes 0 rows" 0 "changes | 0 inserted, 0 updated, 0 deleted" seed --expect-no-changes
echo "$LAST" | sed -n '/^rows after seed/,/^note/p' | grep -v '^note' > "$WORK/rows-2.txt"
CASES=$((CASES + 1))
if cmp -s "$WORK/rows-1.txt" "$WORK/rows-2.txt" && [ "$(wc -l <"$WORK/rows-1.txt")" -ge 30 ]; then echo "ok   | row counts equal after both runs ($(($(wc -l <"$WORK/rows-1.txt") - 1)) tables)"; else echo "FAIL | row counts differ between runs"; FAILED=$((FAILED + 1)); fi

sql "update service_translations set subtitle = 'Edited outside the seed' where slug = 'brand-strategy'"
expect "a drifted row fails the no-change run" 1 "FAIL | idempotency | 1 rows changed" seed --expect-no-changes
expect "the seed restored it" 0 "changes | 0 inserted, 0 updated, 0 deleted" seed --expect-no-changes

sql "update services set version = 2 where key = 'brand-strategy'; update service_translations set subtitle = 'Edited in the admin' where slug = 'brand-strategy'"
expect "an admin edit is kept" 0 "service_translations | 0 | 0 | 0 | 11 | 1" seed --expect-no-changes
sql "update services set version = 1 where key = 'brand-strategy'"
seed >/dev/null
M="(select media_id from media_translations where locale = 'nl' order by media_id limit 1)"
sql "update media set version = 2 where id = $M; update media_translations set alt = 'Edited in the admin' where locale = 'nl' and media_id = $M"
expect "an admin alt text edit is kept" 0 "media_translations | 0 | 0 | 0 | 58 | 2" seed --expect-no-changes
sql "update site_settings set version = 2, organization_name = 'Edited in the admin'"
expect "an admin settings edit is kept" 0 "site_settings | 0 | 0 | 0 | 0 | 1" seed --expect-no-changes
sql "update media set version = 1 where version = 2; update site_settings set version = 1"
seed >/dev/null

# Redirects (B6 ruling): an existing row is never overwritten; a missing seed row is inserted again.
FIRST="(select min(from_path) from redirects where source = 'migration')"
sql "update redirects set to_path = '/edited-in-admin/' where from_path = $FIRST"
expect "an admin redirect edit is kept" 0 "redirects | 0 | 0 | 0 | 63 | 1" seed --expect-no-changes
expect "the edited redirect target survived the seed" 0 "/edited-in-admin/" val "select to_path from redirects where from_path = $FIRST"
sql "delete from redirects where to_path = '/edited-in-admin/'"
expect "a deleted seed redirect is inserted again" 0 "redirects | 1 | 0 | 0 | 63 | 0" seed

VARIANT="$(find "$MEDIA_LOCAL_ROOT" -name '*-320.webp' | head -1)"
rm -f "$VARIANT"
expect "a lost media file is restored without a row change" 0 "files restored" seed --expect-no-changes
CASES=$((CASES + 1))
if [ -f "$VARIANT" ] && ! grep -qF "0 files restored" <<<"$LAST"; then echo "ok   | the restored file exists"; else echo "FAIL | the media file was not restored"; FAILED=$((FAILED + 1)); fi

expect "reads pass on the seeded database" 0 "PASS |" reads
sql "update case_studies set status = 'draft' where legacy_wp_id = (select min(legacy_wp_id) from case_studies)"
expect "an unpublished case study fails the floor" 1 "case studies: 6, expected 7" reads
seed >/dev/null
Q="chr(34) || 'text' || chr(34) || ': ' || chr(34)"
sql "update label_translations set description = regexp_replace(description::text, $Q, $Q || '[CONFIRM: unclosed ')::jsonb where label_id = (select id from labels where key = 'aspen-digital')"
expect "a broken placeholder in rendered HTML fails" 1 "rendered HTML contains [CONFIRM" reads
seed >/dev/null
expect "reads pass again after a reseed" 0 "PASS |" reads

if [ "$CASES" != 18 ]; then echo "ERROR | ran $CASES cases, declared 18"; exit 2; fi
if [ "$FAILED" != 0 ]; then echo "RESULT FAIL | $FAILED of $CASES cases"; exit 1; fi
echo "RESULT PASS | $CASES of 18 cases"
