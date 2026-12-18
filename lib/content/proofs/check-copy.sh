#!/usr/bin/env bash
# Proves the copy gate: the real English copy passes with 797 lines; planted defects in copies of it each fail
# for their own reason; the Dutch copy parses with the same parser. Declared cases: 10.
set -u
cd "$(dirname "$0")/.."
DECLARED=10
CASES=0
FAILED=0
TSX=../../node_modules/.bin/tsx
EN=../../docs/copy/en
NL=../../docs/copy/nl
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

run() { perl -e 'alarm 90; exec @ARGV' "$TSX" src/copy/check-copy.ts "$@" 2>&1; }

# expect <name> <exit> <text> -- <check-copy args>
expect() {
  local name="$1" want="$2" text="$3"; shift 4
  CASES=$((CASES + 1))
  local out code
  out="$(run "$@")"; code=$?
  if [ "$code" = "$want" ] && grep -qF -- "$text" <<<"$out"; then
    echo "ok   | $name (exit $code)"
  else
    echo "FAIL | $name (exit $code, wanted $want with \"$text\")"; echo "$out" | tail -3 | sed 's/^/       /'
    FAILED=$((FAILED + 1))
  fi
}

# fixture <name> <file> <perl substitution>: a copy of the English folder with one planted change
fixture() {
  local dir="$WORK/$1"
  cp -R "$EN" "$dir"
  perl -0pi -e "$3" "$dir/$2"
  if cmp -s "$EN/$2" "$dir/$2"; then echo "ERROR | fixture $1 did not change $2"; exit 2; fi
  echo "$dir"
}

expect "English copy passes" 0 "PASS | 797 shipping lines parsed, every line mapped" -- --expect 797

D=$(fixture malformed home.md 's/^- \[fixed\] Heading \(h1\): /- [fixed] Heading: /m') || exit 2
expect "line without its tag" 1 "malformed shipping line" -- --dir "$D" --expect 797

D=$(fixture dropped team.md 's/^- \[fixed\] Intro \(p\): .*\n//m') || exit 2
expect "one line deleted" 1 "796 shipping lines, expected 797" -- --dir "$D" --expect 797

D=$(fixture confirm case-foravida.md 's/\[CONFIRM: \+38%\]/[CONFIRM: +38%/') || exit 2
expect "unclosed placeholder" 1 "unclosed or nested [CONFIRM" -- --dir "$D" --expect 797

D=$(fixture count about.md 's/\(55 characters\)/(54 characters)/') || exit 2
expect "title count does not match" 1 "stated 54 characters, measured 55" -- --dir "$D" --expect 797

D=$(fixture orphan case-foravida.md 's/\] Paragraph 2 \(p\): ForaVida has/] Paragraph 9 (p): ForaVida has/') || exit 2
expect "fallback without its line" 1 "fallback has no line" -- --dir "$D" --expect 797

D=$(fixture unused case-foravida.md 's/^(- \[CT2.client_name\] Client name \(p\): ForaVida)$/$1\n- [CT2.owner] Owner note (p): Planted line/m') || exit 2
expect "line no mapper uses" 1 "is used by no mapper" -- --dir "$D" --expect 798

D=$(fixture drift thank-you.md 's/Return home/Back home/') || exit 2
expect "catalog differs from copy" 1 "FAIL | catalog" -- --dir "$D" --expect 797

expect "Dutch copy parses and maps" 0 "PASS | 796 shipping lines parsed" -- --dir "$NL" --locale nl --no-catalog

cp -R "$NL" "$WORK/nl-nosource"
perl -0pi -e 's/^- Source: .*\n//m' "$WORK/nl-nosource/home.md"
expect "Dutch file without Source" 1 'lacks the "- Source:" header' -- --dir "$WORK/nl-nosource" --locale nl

if [ "$CASES" != "$DECLARED" ]; then echo "FAIL | ran $CASES cases, declared $DECLARED"; exit 1; fi
if [ "$FAILED" -gt 0 ]; then echo "FAIL | $FAILED of $CASES cases"; exit 1; fi
echo "PASS | $CASES of $DECLARED cases"
