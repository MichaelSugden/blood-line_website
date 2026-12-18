#!/usr/bin/env bash
# Proves the start-up migration baseline (18 cases) on a throwaway in-memory PGlite (port 5440).
# With --known-bad, runs the same cases against a copy of migrate.ts whose refusal is removed: that run must fail.
set -u
cd "$(dirname "$0")/.."

PORT=5440
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres"
LOG="$(mktemp)"
BAD=".known-bad"

../../node_modules/.bin/pglite-server --db=memory:// --host=127.0.0.1 --port="$PORT" --max-connections=4 >"$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -f "$LOG"; rm -rf "$BAD"' EXIT

for _ in $(seq 1 60); do grep -q listening "$LOG" && break; sleep 0.5; done
grep -q listening "$LOG" || { echo "ERROR | proof database did not start"; exit 2; }

if [ "${1:-}" = "--known-bad" ]; then
  rm -rf "$BAD" && mkdir -p "$BAD" && cp -R src proofs "$BAD"/
  n=$(perl -0 -ne 'print scalar(() = /if \(differences\.length\) throw new SchemaBaselineError\(differences\);/g)' "$BAD/src/migrate.ts")
  [ "$n" = 1 ] || { echo "ERROR | refusal line found $n times, expected 1"; exit 2; }
  perl -0pi -e 's/if \(differences\.length\) throw new SchemaBaselineError\(differences\);//' "$BAD/src/migrate.ts"
  perl -e 'alarm shift; exec @ARGV or die "exec failed: $!"' 240 ../../node_modules/.bin/tsx "$BAD/proofs/check-baseline.ts"
  exit $?
fi
perl -e 'alarm shift; exec @ARGV or die "exec failed: $!"' 240 ../../node_modules/.bin/tsx proofs/check-baseline.ts
exit $?
