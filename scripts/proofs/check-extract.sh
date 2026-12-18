#!/usr/bin/env bash
# Proves the extract and the redirect count: a fresh extract equals the committed seed-data; planted defects in a
# copy of the SEO redirect table each fail. Needs the intake folder (local only). Declared cases: 5.
set -u
cd "$(dirname "$0")/.."
DECLARED=5
CASES=0
FAILED=0
ROOT="$(cd ../.. && pwd)"
INTAKE="$ROOT/00-intake"
SEO="$ROOT/01-deliverables/seo/technical-seo-requirements.md"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

extract() { perl -e 'alarm 60; exec @ARGV' ../node_modules/.bin/tsx src/extract-intake.ts --intake "$INTAKE" --seo "$1" --out "$2" 2>&1; }

expect() {
  local name="$1" want="$2" text="$3" seo="$4" out="$5"
  CASES=$((CASES + 1))
  mkdir -p "$out"
  local res code
  res="$(extract "$seo" "$out")"; code=$?
  if [ "$code" = "$want" ] && grep -qF -- "$text" <<<"$res"; then echo "ok   | $name (exit $code)"
  else echo "FAIL | $name (exit $code, wanted $want with \"$text\")"; echo "$res" | tail -2 | sed 's/^/       /'; FAILED=$((FAILED + 1)); fi
}

plant() {
  perl -0pe "$2" "$SEO" >"$WORK/$1.md"
  if cmp -s "$SEO" "$WORK/$1.md"; then echo "ERROR | plant $1 changed nothing"; exit 2; fi
  echo "$WORK/$1.md"
}

expect "table as it stands" 0 "64 redirects (table 78 rows: 14 keep, 64 x 301, 0 x 410)" "$SEO" "$WORK/fresh"
CASES=$((CASES + 1))
if diff -r "$WORK/fresh" seed-data >/dev/null; then echo "ok   | fresh extract equals committed seed-data"
else echo "FAIL | fresh extract differs from committed seed-data"; diff -r "$WORK/fresh" seed-data | head -5; FAILED=$((FAILED + 1)); fi

expect "row 40 deleted" 1 "row 40 is numbered 41" "$(plant del 's/^\| 40 \|.*\n//m')" "$WORK/a"
expect "row 40 duplicated as 41" 1 "is numbered" "$(plant dup 's/^(\| 40 \|[^\n]*)\n/$1\n$1\n/m')" "$WORK/b"
expect "total line says 77" 1 "stated" "$(plant total 's/\*\*Total: 78 rows/**Total: 77 rows/')" "$WORK/c"

if [ "$CASES" != "$DECLARED" ]; then echo "FAIL | ran $CASES cases, declared $DECLARED"; exit 1; fi
if [ "$FAILED" -gt 0 ]; then echo "FAIL | $FAILED of $CASES cases"; exit 1; fi
echo "PASS | $CASES of $DECLARED cases"
