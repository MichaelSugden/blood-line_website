#!/usr/bin/env bash
# Proves check:admin-api and check:admin-ui leave no test accounts or rows behind when a run stops early (QA2-m2):
# stopped by SIGTERM or SIGINT once the accounts exist and again mid-way, Ctrl+C through pnpm, and a run whose API
# sign-in fails. Known-bads: a copy without the signal handler and the fix round 1 version both leave accounts, and the
# start-up sweep then removes them while it keeps the accounts of a run that is still going.
# Usage: APP_SECRET=<server's> [PROOF_LOGS=<folder to keep the logs>] bash scripts/proofs/check-cleanup.sh <base-url> <server-log>
# Writes to DATABASE_URL like the checks it runs: local databases only, never production.
set -u
cd "$(dirname "$0")/.."
ROOT="$(pwd)/.."
BASE="${1:-}"
SLOG="${2:-}"
[ -n "$BASE" ] && [ -f "$SLOG" ] && [ -n "${APP_SECRET:-}" ] && [ -n "${DATABASE_URL:-}" ] || {
  echo "usage: APP_SECRET=<server's> DATABASE_URL=<local> bash scripts/proofs/check-cleanup.sh <base-url> <server-log>"
  exit 2
}
WORK="$(mktemp -d)"
LOGS="${PROOF_LOGS:-$WORK}"
mkdir -p "$LOGS"
KB=(proofs/.kb-no-handler-admin-ui.ts proofs/.kb-round1-admin-ui.ts)
trap 'rm -rf "$WORK" "${KB[@]}"' EXIT
CASES=0
FAILED=0
DECLARED=12

val() { (cd "$ROOT/lib/db" && node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query(process.argv[1])).then(r=>{console.log(String(Object.values(r.rows[0]??{})[0]??""));return c.end()},e=>{console.error(e.message);process.exit(1)})' "$1"); }
# Row count of every public table, one "table count" line each, except audit_log (audit rows are kept by design) and
# rate_limits (the server's own sign-in and form counters by hashed address and its job locks; the server's daily job
# deletes them after 24 hours).
counts() { (cd "$ROOT/lib/db" && node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});(async()=>{await c.connect();const t=(await c.query("select table_name from information_schema.tables where table_schema=$1 and table_name not in ($2,$3) order by 1",["public","audit_log","rate_limits"])).rows;for(const r of t){const n=(await c.query(`select count(*)::int as n from "${r.table_name}"`)).rows[0].n;console.log(r.table_name+" "+n)}await c.end()})().catch(e=>{console.error(e.message);process.exit(1)})'); }
accounts() { val "select count(*) from users where email like '$1'"; }

verdict() {
  CASES=$((CASES + 1))
  if [ "$2" = ok ]; then echo "PASS | $1"; else echo "FAIL | $1 | $3"; FAILED=$((FAILED + 1)); fi
}

# Starts one check in the background (its own process, so $! is the check), waits until SQL $2 (with PID in it)
# returns at least 1, then sends signal $3. Prints "pid exit-code" when the check has ended.
run_and_stop() {
  local file="$1" ready="$2" sig="$3" log="$4"
  shift 4
  node --import tsx "$file" "$@" >"$log" 2>&1 &
  local pid=$!
  local i
  for i in $(seq 1 1200); do
    kill -0 "$pid" 2>/dev/null || break
    [ "$(val "${ready//PID/$pid}")" -ge 1 ] 2>/dev/null && break
    sleep 0.25
  done
  kill -s "$sig" "$pid" 2>/dev/null
  wait "$pid"
  echo "$pid $?"
}

ui=(src/check-admin-ui.ts "$BASE" --server-log "$SLOG" --engines chromium)
api=(src/check-admin-api.ts "$BASE" --server-log "$SLOG")
# Ready once both accounts of the run exist (1 when true).
UI_READY="select (count(*) >= 2)::int from users where email like 'blcheck-ui-PID-%'"
API_READY="select (count(*) >= 2)::int from users where email like 'blcheck-api-PID-%'"
# A row each check makes mid-way that stays until its clean-up: admin-ui's redirect, admin-api's renamed service.
UI_LATE="select count(*) from redirects r join users u on u.email like 'blcheck-ui-PID-%' where r.from_path like '/check-ui-%-old/'"
API_LATE="select count(*) from services s join users u on u.email like 'blcheck-api-PID-%' where s.key like 'check-%-i'"

[ "$(val "select count(*) from users where email like 'blcheck-%' or email like 'check-%@example.com'")" = 0 ] || { echo "ERROR | test accounts exist before the proof; run a check once to sweep them"; exit 2; }
counts >"$WORK/before.txt" || { echo "ERROR | database not reachable"; exit 2; }

# Same tables, same counts, and no account of this run; prints the differences otherwise.
judge() {
  local name="$1" code="$2" want_code="$3" log="$4" pattern="$5"
  counts >"$WORK/after.txt"
  local left diff
  left="$(accounts "$pattern")"
  diff="$(diff "$WORK/before.txt" "$WORK/after.txt" | grep '^[<>]' | tr '\n' ' ')"
  if [ "$code" = "$want_code" ] && [ "$left" = 0 ] && [ -z "$diff" ]; then verdict "$name (exit $code, 0 accounts, every table count unchanged)" ok
  else verdict "$name" bad "exit $code (wanted $want_code), $left accounts left, changed: ${diff:-none}; log $log"; fi
}

for sig in TERM INT; do
  read -r pid code < <(run_and_stop src/check-admin-ui.ts "$UI_READY" "$sig" "$LOGS/ui-$sig.log" "${ui[@]:1}")
  grep -q "^STOPPED | SIG$sig" "$LOGS/ui-$sig.log" || echo "note | no STOPPED line in $LOGS/ui-$sig.log"
  judge "check:admin-ui, SIG$sig once its accounts exist" "$code" "$([ $sig = TERM ] && echo 143 || echo 130)" "$LOGS/ui-$sig.log" "blcheck-ui-$pid-%"
done

read -r pid code < <(run_and_stop src/check-admin-ui.ts "$UI_LATE" TERM "$LOGS/ui-late.log" "${ui[@]:1}")
judge "check:admin-ui, SIGTERM mid-way (after its upload, case study and redirect exist)" "$code" 143 "$LOGS/ui-late.log" "blcheck-ui-$pid-%"

for sig in TERM INT; do
  read -r pid code < <(run_and_stop src/check-admin-api.ts "$API_READY" "$sig" "$LOGS/api-$sig.log" "${api[@]:1}")
  judge "check:admin-api, SIG$sig once its accounts exist" "$code" "$([ $sig = TERM ] && echo 143 || echo 130)" "$LOGS/api-$sig.log" "blcheck-api-$pid-%"
done

read -r pid code < <(run_and_stop src/check-admin-api.ts "$API_LATE" TERM "$LOGS/api-late.log" "${api[@]:1}")
judge "check:admin-api, SIGTERM mid-way (after its items, media and slug redirect exist)" "$code" 143 "$LOGS/api-late.log" "blcheck-api-$pid-%"

# Ctrl+C in a terminal: SIGINT to the whole process group of pnpm, tsx and the check.
set -m
(cd "$ROOT" && exec corepack pnpm check:admin-ui "$BASE" --server-log "$SLOG" --engines chromium) >"$LOGS/ui-pnpm.log" 2>&1 &
grp=$!
set +m
for _ in $(seq 1 1200); do
  [ "$(val "select count(*) from users where email like 'blcheck-ui-%'")" -ge 2 ] 2>/dev/null && break
  sleep 0.25
done
kill -INT -- "-$grp" 2>/dev/null
wait "$grp"
code=$?
for _ in $(seq 1 240); do pgrep -f "check-admin-ui.ts $BASE" >/dev/null || break; sleep 0.5; done
judge "check:admin-ui through pnpm, Ctrl+C (SIGINT to the process group)" "$([ "$code" -ne 0 ] && echo stopped || echo "$code")" stopped "$LOGS/ui-pnpm.log" "blcheck-ui-%"

# The API sign-in fails (QA2-m2 steps): a TLS front the server's SITE_URL does not name, so the login answers 403.
node --import tsx src/check-admin-ui.ts "$BASE" --server-log "$SLOG" --engines chromium --front https://localhost:3449 >"$LOGS/ui-login.log" 2>&1
code=$?
grep -q "run stopped" "$LOGS/ui-login.log" || echo "note | no 'run stopped' line in $LOGS/ui-login.log"
judge "check:admin-ui, API sign-in refused: run stopped" "$code" 1 "$LOGS/ui-login.log" "blcheck-ui-%"

# Known-bad 1: the same check without its signal handler must leave both accounts behind on SIGTERM.
sed 's#from "./check-cleanup"#from "../src/check-cleanup"#; s#^  installStopHandlers();$#  void installStopHandlers;#' src/check-admin-ui.ts >"${KB[0]}"
[ "$(grep -c 'void installStopHandlers;' "${KB[0]}")" = 1 ] || { echo "ERROR | known-bad copy not planted"; exit 2; }
pgrep -f chrome-headless-shell | sort >"$WORK/browsers-before.txt"
read -r kb1 code < <(run_and_stop "${KB[0]}" "$UI_READY" TERM "$LOGS/kb-nohandler.log" "${ui[@]:1}")
# Without the handler nobody closes its browser: stop the browser processes this run left, by PID.
sleep 1
pgrep -f chrome-headless-shell | sort | comm -13 "$WORK/browsers-before.txt" - | while read -r b; do kill "$b" 2>/dev/null; done
set -- "$(accounts "blcheck-ui-$kb1-%")"
[ "$1" = 2 ] && verdict "known-bad: without the signal handler SIGTERM leaves 2 accounts (exit $code)" ok || verdict "known-bad: without the signal handler" bad "$1 accounts left, wanted 2"

# Known-bad 2: the fix round 1 check (clean-up registered after the API sign-in) must leave both accounts when it fails.
git -C "$ROOT" show 67dc113:scripts/src/check-admin-ui.ts >"${KB[1]}"
node --import tsx "${KB[1]}" "$BASE" --server-log "$SLOG" --engines chromium --front https://localhost:3449 >"$LOGS/kb-round1.log" 2>&1
code=$?
set -- "$(accounts "check-ui-%@example.com")"
[ "$1" = 2 ] && verdict "known-bad: the fix round 1 check leaves 2 accounts when the API sign-in fails (exit $code)" ok || verdict "known-bad: the fix round 1 check" bad "$1 accounts left, wanted 2"

# The start-up sweep: removes the 4 leftovers of the dead runs above, keeps an account of a run that is still going.
sleep 600 &
live=$!
val "insert into users (email, name, role, status, password_hash) values ('blcheck-ui-$live-aaaaaa-ch-admin@example.com', 'Check live', 'editor', 'disabled', 'x') returning 1" >/dev/null
(cd "$ROOT/scripts" && node --import tsx -e 'import("./src/check-cleanup.ts").then(async (m) => { const r = await m.sweepLeftovers(); console.log(JSON.stringify(r)); const db = await import("@workspace/db"); await db.closeDb(); })') >"$LOGS/sweep.log" 2>&1
removed="$(node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").pop());console.log(r.removed.length+" "+r.kept.length)' "$LOGS/sweep.log" 2>/dev/null)"
left="$(val "select count(*) from users where (email like 'blcheck-%' or email like 'check-%@example.com') and email not like 'blcheck-ui-$live-%'")"
kept="$(accounts "blcheck-ui-$live-%")"
[ "$removed" = "4 1" ] && [ "$left" = 0 ] && [ "$kept" = 1 ] && verdict "start-up sweep: 4 leftovers of dead runs removed, the running run's account kept" ok || verdict "start-up sweep" bad "removed/kept '$removed', $left leftovers, live account $kept; log $LOGS/sweep.log"
kill "$live" 2>/dev/null
wait "$live" 2>/dev/null
val "delete from users where email like 'blcheck-ui-$live-%' returning 1" >/dev/null
counts >"$WORK/after.txt"
d="$(diff "$WORK/before.txt" "$WORK/after.txt" | grep '^[<>]' | tr '\n' ' ')"
[ -z "$d" ] && verdict "after the proof: every table count equals the start" ok || verdict "after the proof" bad "changed: $d"

if [ "$CASES" -ne "$DECLARED" ]; then
  echo "RESULT FAIL | ran $CASES cases, declared $DECLARED"
  exit 1
fi
[ "$FAILED" = 0 ] && { echo "RESULT PASS | $CASES of $DECLARED cases"; exit 0; }
echo "RESULT FAIL | $FAILED of $CASES cases"
exit 1
