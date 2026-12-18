#!/usr/bin/env bash
# Proves check:launch reads the database: one planted change per rule moves exactly that rule's count, and three
# sabotaged copies of the judges make the self-test fail exactly the cases they should. In-memory PGlite on port 5441.
set -u
cd "$(dirname "$0")/.."
ROOT="$(pwd)/.."

PORT=5441
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres"
export DATABASE_POOL_MAX=4
WORK="$(mktemp -d)"
export MEDIA_LOCAL_ROOT="$WORK/media"
LOG="$WORK/pg.log"
KB=".known-bad-launch"
CASES=0
FAILED=0
DECLARED=25

"$ROOT/node_modules/.bin/pglite-server" --db=memory:// --host=127.0.0.1 --port="$PORT" --max-connections=6 >"$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -rf "$WORK" "$KB"' EXIT
for _ in $(seq 1 60); do grep -q listening "$LOG" && break; sleep 0.5; done
grep -q listening "$LOG" || { echo "ERROR | proof database did not start"; exit 2; }

sql() { (cd "$ROOT/lib/db" && node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query(process.argv[1])).then(r=>{if([].concat(r).some(x=>x.command!=="SELECT"&&x.rowCount===0)){console.error("a statement changed 0 rows");process.exit(3)}return c.end()},e=>{console.error(e.message);process.exit(1)})' "$1") || { echo "ERROR | planted change did not apply: $1"; exit 2; }; }
val() { (cd "$ROOT/lib/db" && node -e 'const pg=require("pg");const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query(process.argv[1])).then(r=>{console.log(String(Object.values(r.rows[0]??{})[0]??""));return c.end()},e=>{console.error(e.message);process.exit(1)})' "$1"); }

# Environment with every setting launch-ready, so the content rules stand alone.
GOOD_ENV=(APP_SECRET=0123456789abcdef0123456789abcdef0123456789abcdef SITE_URL=https://example.test RESEND_API_KEY=test-value MAIL_FROM=no-reply@example.test CONTACT_TO=office@example.test GTM_ID=GTM-TEST000)
# Writes "rule n" lines for one run; the run must end with its own RESULT line.
counts() {
  local out
  out="$(env "${GOOD_ENV[@]}" "$@" perl -e 'alarm shift; exec @ARGV or die "exec failed: $!"' 120 "$ROOT/node_modules/.bin/tsx" src/check-launch.ts 2>&1)"
  echo "$out" | grep -q '^RESULT ' || { echo "ERROR | check:launch gave no RESULT line"; echo "$out" | tail -5; exit 2; }
  echo "$out" | sed -n '/^rule | issues$/,/^RESULT/p' | grep -E '^[a-z-]+ \| [0-9]+$' | sed 's/ | / /'
}

# expect_delta <name> <rule> <change> [env overrides...]: that rule moves by <change>, every other rule stays.
expect_delta() {
  CASES=$((CASES + 1))
  local name="$1" rule="$2" change="$3"
  shift 3
  counts "$@" > "$WORK/now.txt"
  local bad
  bad="$(awk -v r="$rule" -v c="$change" 'NR==FNR{b[$1]=$2;next}{want=b[$1]+($1==r?c:0); if($2!=want) print $1" "b[$1]"->"$2}' "$WORK/base.txt" "$WORK/now.txt")"
  if [ -z "$bad" ] && [ "$(wc -l <"$WORK/now.txt")" -ge 13 ]; then echo "ok   | $name ($rule $change)"; else echo "FAIL | $name: $bad"; FAILED=$((FAILED + 1)); fi
}

# Two rules move together (name, rule1, change1, rule2, change2).
expect_delta2() {
  CASES=$((CASES + 1))
  local name="$1" r1="$2" c1="$3" r2="$4" c2="$5"
  counts > "$WORK/now.txt"
  local bad
  bad="$(awk -v r1="$r1" -v c1="$c1" -v r2="$r2" -v c2="$c2" 'NR==FNR{b[$1]=$2;next}{want=b[$1]+($1==r1?c1:0)+($1==r2?c2:0); if($2!=want) print $1" "b[$1]"->"$2}' "$WORK/base.txt" "$WORK/now.txt")"
  if [ -z "$bad" ] && [ "$(wc -l <"$WORK/now.txt")" -ge 13 ]; then echo "ok   | $name ($r1 $c1, $r2 $c2)"; else echo "FAIL | $name: $bad"; FAILED=$((FAILED + 1)); fi
}

perl -e 'alarm 400; exec @ARGV or die "exec failed: $!"' "$ROOT/node_modules/.bin/tsx" src/seed.ts > "$WORK/seed.log" 2>&1 || { echo "ERROR | seed failed"; tail -5 "$WORK/seed.log"; exit 2; }
counts > "$WORK/base.txt"
CASES=$((CASES + 1))
# locale-missing 0: two seeded posts are in one language only; contact 0: CONTACT_TO stands in for the empty settings list.
if grep -qx 'confirm 68' "$WORK/base.txt" && grep -qx 'legal-missing 4' "$WORK/base.txt" && grep -qx 'secret 0' "$WORK/base.txt" && grep -qx 'locale-missing 0' "$WORK/base.txt" && grep -qx 'contact 0' "$WORK/base.txt" && grep -qx 'figures-hidden 7' "$WORK/base.txt" && grep -qx 'analytics 0' "$WORK/base.txt"; then
  echo "ok   | seeded baseline: $(tr '\n' ',' <"$WORK/base.txt")"
else
  echo "FAIL | seeded baseline: $(tr '\n' ',' <"$WORK/base.txt")"; FAILED=$((FAILED + 1))
fi

LOC="(select location_id from location_translations where locale = 'nl' order by location_id limit 1)"
CASE="(select id from case_studies order by id limit 1)"
HERO="$(val "select hero_media_id from case_studies where id = $CASE")"
ALT_NL="$(val "select alt from media_translations where media_id = '$HERO' and locale = 'nl'")"
ALT_EN="$(val "select alt from media_translations where media_id = '$HERO' and locale = 'en'")"
[ -n "$HERO" ] && [ -n "$ALT_NL" ] && [ -n "$ALT_EN" ] || { echo "ERROR | no hero image with alt text to plant on"; exit 2; }
q() { printf "%s" "$1" | sed "s/'/''/g"; }

sql "update location_translations set display_name = display_name || ' [CONFIRM: x]' where locale = 'nl' and location_id = $LOC"
expect_delta "placeholder in a published location name" confirm 1
sql "update location_translations set display_name = replace(display_name, ' [CONFIRM: x]', '') where locale = 'nl' and location_id = $LOC"

sql "update media_translations set alt = '' where media_id = '$HERO' and locale = 'nl'"
expect_delta "blank Dutch alt on a case study hero" alt-missing 1
sql "update media_translations set alt = '$(q "$ALT_NL")' where media_id = '$HERO' and locale = 'nl'"

sql "update media_translations set alt = 'Photo to come' where media_id = '$HERO' and locale = 'en'"
expect_delta "note-like English alt on a case study hero" alt-note 1
sql "update media_translations set alt = '$(q "$ALT_EN")' where media_id = '$HERO' and locale = 'en'"

sql "update case_studies set hero_media_id = null where id = $CASE"
expect_delta "case study without its hero" cover-missing 1
sql "update case_studies set hero_media_id = '$HERO' where id = $CASE"

sql "update location_translations set is_published = false where locale = 'nl' and location_id = $LOC"
expect_delta "published location with Dutch unpublished" locale-missing 1
sql "update location_translations set is_published = true where locale = 'nl' and location_id = $LOC"

sql "update fixed_page_translations set body = '{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Legal text\"}]}]}' where page_key = 'privacy' and locale = 'en'"
expect_delta "privacy text added in English" legal-missing -1
sql "update fixed_page_translations set body = null where page_key = 'privacy' and locale = 'en'"

sql "update site_settings set contact_recipients = '[\"office@example.test\"]'"
expect_delta "recipients in the settings stand in for an empty CONTACT_TO" contact 0 CONTACT_TO=
sql "update site_settings set contact_recipients = '[]'"

POST="(select post_id from post_translations where is_published and locale = 'en' order by post_id limit 1)"
TITLE="$(val "select title from post_translations where locale = 'en' and post_id = $POST")"
[ -n "$TITLE" ] || { echo "ERROR | no published English post to plant on"; exit 2; }
sql "update post_translations set title = '' where locale = 'en' and post_id = $POST"
expect_delta "published English post with an empty title" field-missing 1
sql "update post_translations set title = '$(q "$TITLE")' where locale = 'en' and post_id = $POST"

sql "update site_settings set default_og_media_id = '$HERO'"
expect_delta "a default share image set" share-image -1
sql "update site_settings set default_og_media_id = null"

sql "update client_logos set show_on_home = true where id = (select id from client_logos where not show_on_home order by sort_order limit 1)"
expect_delta "another draft logo marked for home" draft-reference 1
sql "update client_logos set show_on_home = false where id = (select id from client_logos where show_on_home order by sort_order desc limit 1)"

sql "update case_studies set figures_confirmed_at = now() where id = $CASE"
# Confirmed figures are shown, so their two [CONFIRM] metric values become confirm issues.
expect_delta2 "figures of one case study confirmed" figures-hidden -1 confirm 2
sql "update case_studies set figures_confirmed_at = null where id = $CASE"

expect_delta "no GTM_ID" analytics 1 GTM_ID=
expect_delta "APP_SECRET of 20 characters" secret 1 APP_SECRET=short-secret-20chars
expect_delta "SITE_URL on http" site-url 1 SITE_URL=http://example.test
expect_delta "no mail provider key" mail 1 RESEND_API_KEY=
expect_delta "no CONTACT_TO and no recipients in the settings" contact 1 CONTACT_TO=
counts > "$WORK/after.txt"
CASES=$((CASES + 1))
if cmp -s "$WORK/base.txt" "$WORK/after.txt"; then echo "ok   | every plant restored (counts equal the baseline)"; else echo "FAIL | counts differ from the baseline after restoring"; FAILED=$((FAILED + 1)); fi

# Sabotaged judges: the self-test must fail exactly the cases that depend on the removed rule.
sabotage() {
  CASES=$((CASES + 1))
  local name="$1" pattern="$2" replacement="$3" want="$4" n out code
  rm -rf "$KB" && mkdir -p "$KB" && cp -R src/launch "$KB/launch"
  printf 'import { selfTest } from "./launch/self-test";\nprocess.exit(await selfTest());\n' > "$KB/run.ts"
  n="$(P="$pattern" perl -0 -ne 'print scalar(() = /\Q$ENV{P}\E/g)' "$KB/launch/judge.ts")"
  [ "$n" = 1 ] || { echo "ERROR | sabotage target for \"$name\" found $n times"; exit 2; }
  P="$pattern" R="$replacement" perl -0pi -e 's/\Q$ENV{P}\E/$ENV{R}/' "$KB/launch/judge.ts"
  out="$(perl -e 'alarm shift; exec @ARGV or die "exec failed: $!"' 120 "$ROOT/node_modules/.bin/tsx" "$KB/run.ts" 2>&1)"; code=$?
  if [ "$code" = 1 ] && grep -qx "RESULT FAIL | $want of 85 self-test cases" <<<"$out"; then echo "ok   | sabotaged judge, $name: self-test fails $want cases"; else echo "FAIL | sabotaged judge, $name: exit $code, $(grep '^RESULT\|^ERROR' <<<"$out")"; FAILED=$((FAILED + 1)); fi
}
sabotage "legal rule removed" 'add("legal-missing", `${p.key} (${p.locale})`, "no legal text in the page body");' 'void 0;' 2
sabotage "note-like alt rule off" 'for (const [re, why] of NOTE_PATTERNS) if (re.test(alt)) return why;' '' 9
sabotage "robots Disallow rule removed" 'add("robots", "/robots.txt", "Disallow: / for every crawler");' 'void 0;' 1
sabotage "required translation text not checked" 'for (const k of req.tr) if (blank(t.fields[k])) add("field-missing", at, `${k} is empty`);' 'void 0;' 2
sabotage "contact issue when either source is empty" 'pickRecipients(s?.contactRecipients, to)' '(to.length && s?.contactRecipients?.length ? to : [])' 2
sabotage "hidden result figures not reported" 'if (item.hiddenFigures) add(' 'if (false) add(' 1
sabotage "post with no published language not checked" 'if (!required.length && item.type !== "client_logos" && !item.translations.some((t) => t.published))' 'if (false)' 1

if [ "$CASES" != "$DECLARED" ]; then echo "ERROR | ran $CASES cases, declared $DECLARED"; exit 2; fi
if [ "$FAILED" != 0 ]; then echo "RESULT FAIL | $FAILED of $CASES cases"; exit 1; fi
echo "RESULT PASS | $CASES of $DECLARED cases"
