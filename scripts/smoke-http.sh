#!/usr/bin/env bash
# HTTP smoke check against a running site: status, content type and key markup per route.
# Usage: bash scripts/smoke-http.sh http://localhost:3000
set -u
BASE="${1:?usage: smoke-http.sh <base-url>}"
DECLARED=8
CASES=0
FAILED=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# probe <method> <path> <status> <content type prefix> <text the body must contain, or empty>
probe() {
  CASES=$((CASES + 1))
  local method="$1" path="$2" want="$3" type="$4" text="$5" code ctype
  local head_flag=()
  [ "$method" = HEAD ] && head_flag=(-I)
  rm -f "$TMP/h" "$TMP/b"; touch "$TMP/h" "$TMP/b"
  code="$(curl -sS --max-time 15 ${head_flag[@]+"${head_flag[@]}"} -D "$TMP/h" -o "$TMP/b" -w '%{http_code}' "$BASE$path")" || code="curl-error"
  ctype="$(grep -i '^content-type:' "$TMP/h" | head -1 | tr -d '\r' | cut -d' ' -f2-)"
  local status_line
  status_line="$(head -1 "$TMP/h" | tr -d '\r')"
  if [ "$code" = "$want" ] && [[ "$ctype" == "$type"* ]] && { [ -z "$text" ] || grep -qF -- "$text" "$TMP/b"; }; then
    echo "ok   | $method $path | $status_line | $ctype"
  else
    echo "FAIL | $method $path | got $code ($ctype), wanted $want ($type) with \"$text\""
    FAILED=$((FAILED + 1))
  fi
}

probe GET / 200 "text/html" "<title>Full-service marketing, one team of specialists | Bloodline</title>"
probe GET / 200 "text/html" '<script type="application/json" id="__DATA__">{"routeId":"home","locale":"en","status":200}</script>'
probe HEAD / 200 "text/html" ""
probe GET /nl/ 200 "text/html" '<html lang="nl">'
probe GET /api/healthz 200 "application/json" '"status":"ok"'
probe GET /this-page-does-not-exist/ 404 "text/html" "<h1"
probe GET /nl/bestaat-niet/ 404 "text/html" "Pagina niet gevonden"
probe GET /api/no-such-endpoint 404 "application/json" '"not_found"'

if [ "$CASES" != "$DECLARED" ]; then echo "ERROR | ran $CASES cases, declared $DECLARED"; exit 2; fi
if [ "$FAILED" != 0 ]; then echo "RESULT FAIL | $FAILED of $CASES cases | $BASE"; exit 1; fi
echo "RESULT PASS | $CASES of $DECLARED cases | $BASE"
