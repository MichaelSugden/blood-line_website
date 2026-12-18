#!/usr/bin/env bash
# Proves the unit tests: 13 pass on the real code, and each of two sabotaged copies of the renderer fails them.
set -u
cd "$(dirname "$0")/.."
TSX="$(pwd)/../../node_modules/.bin/tsx"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
CASES=0
FAILED=0

# expect <name> <wanted exit code> <regex the output must match> <folder>
expect() {
  CASES=$((CASES + 1))
  local out code
  out="$(cd "$4" && perl -e 'alarm 120; exec @ARGV' "$TSX" --test test/*.test.ts 2>&1)"; code=$?
  if [ "$code" = "$2" ] && grep -qE -- "$3" <<<"$out"; then echo "ok   | $1 (exit $code)"; else echo "FAIL | $1 (exit $code, wanted $2 with \"$3\")"; FAILED=$((FAILED + 1)); fi
}

expect "unit tests pass" 0 "# pass 13" .

mkdir -p "$WORK/a" "$WORK/b"
cp -R src test "$WORK/a/"
cp -R src test "$WORK/b/"
perl -pi -e 's/return text\.replace/return text; text.replace/' "$WORK/a/src/rich-text/confirm.ts"
cmp -s src/rich-text/confirm.ts "$WORK/a/src/rich-text/confirm.ts" && { echo "ERROR | escaping sabotage did not apply"; exit 2; }
expect "no escaping fails" 1 "not ok [0-9]+ - text is escaped" "$WORK/a"
perl -pi -e 's/if \(mode === "highlight"\) return content \?\? \[\];/return content ?? [];/' "$WORK/b/src/rich-text/render.ts"
cmp -s src/rich-text/render.ts "$WORK/b/src/rich-text/render.ts" && { echo "ERROR | fallback sabotage did not apply"; exit 2; }
expect "fallback ignored fails" 1 "not ok [0-9]+ - fallback mode ships the stored fallback" "$WORK/b"

if [ "$CASES" != 3 ]; then echo "ERROR | ran $CASES cases, declared 3"; exit 2; fi
if [ "$FAILED" != 0 ]; then echo "RESULT FAIL | $FAILED of $CASES cases"; exit 1; fi
echo "RESULT PASS | $CASES of 3 cases"
