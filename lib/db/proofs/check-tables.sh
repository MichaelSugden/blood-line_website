#!/usr/bin/env bash
# Proves the table check: passes on a fresh migrated database and fails on three planted defects.
# Uses its own in-memory PGlite on port 5434, so the development database is never touched.
set -u
cd "$(dirname "$0")/.."

PORT=5434
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres"
LOG="$(mktemp)"
CASES=0
FAILED=0

../../node_modules/.bin/pglite-server --db=memory:// --host=127.0.0.1 --port="$PORT" --max-connections=4 >"$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -f "$LOG"' EXIT

for _ in $(seq 1 60); do grep -q listening "$LOG" && break; sleep 0.5; done
grep -q listening "$LOG" || { echo "ERROR | proof database did not start"; exit 2; }

sql() { node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query(process.argv[1])).then(()=>c.end(),e=>{console.error(e.message);process.exit(1)})' "$1"; }
check() { perl -e 'alarm 60; exec @ARGV' ../../node_modules/.bin/tsx "${CHECK_TABLES_SCRIPT:-src/check-tables.ts}" 2>&1; }

# expect <name> <exit code> <text the output must contain>
expect() {
  CASES=$((CASES + 1))
  local out code
  out="$(check)"; code=$?
  if [ "$code" = "$2" ] && grep -qF -- "$3" <<<"$out"; then
    echo "ok   | $1 (exit $code)"
  else
    echo "FAIL | $1 (exit $code, wanted $2 with \"$3\")"
    FAILED=$((FAILED + 1))
  fi
}

perl -e 'alarm 60; exec @ARGV' ../../node_modules/.bin/tsx src/migrate-cli.ts >/dev/null || { echo "ERROR | migrate failed"; exit 2; }

expect "fresh database passes" 0 "PASS | 32 tables"
sql "insert into users (email, name, role) values ('proof@example.test', 'Proof', 'admin')"
expect "a user row fails" 1 "users holds 1 rows"
sql "delete from users"
sql "drop table audit_log"
expect "a missing table fails" 1 "database misses: audit_log"
sql "create table audit_log (id int); create table extra_table (id int)"
expect "an extra table fails" 1 "database has extra: extra_table"

if [ "$CASES" != 4 ]; then echo "ERROR | ran $CASES cases, declared 4"; exit 2; fi
if [ "$FAILED" != 0 ]; then echo "RESULT FAIL | $FAILED of $CASES cases"; exit 1; fi
echo "RESULT PASS | $CASES of 4 cases"
