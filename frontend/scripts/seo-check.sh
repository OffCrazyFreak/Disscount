#!/usr/bin/env bash
# Checks status codes and head tags of a running build the way a crawler sees them.
# Usage: scripts/seo-check.sh http://localhost:3311
set -uo pipefail

BASE="${1:?Usage: scripts/seo-check.sh <base-url> [full|deploy] [expected-origin]}"
BASE="${BASE%/}"

MODE="${2:-full}"
ORIGIN="${3:-$BASE}"
ORIGIN="${ORIGIN%/}"

if [[ "$MODE" != full && "$MODE" != deploy ]]; then
  echo "Expected deploy or full" >&2
  exit 2
fi

# Next finishes metadata for this crawler before streaming.
BOT_AGENT="Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"

# A well-formed GTIN-13 with a valid check digit that no chain sold on 2026-11-23.
UNKNOWN_EAN="3850000000002"

# The sitemap protocol allows this many URLs in one file.
MAX_SITEMAP_URLS=50000

failures=0
body_file="$(mktemp)"
headers="$(mktemp)"
locations="$(mktemp)"
trap 'rm -f "$body_file" "$headers" "$locations"' EXIT

pass() { printf 'ok    %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }

# Fetches a path into $body_file and prints the status code.
fetch() {
  : > "$body_file"
  curl -sS --compressed -D "$headers" -o "$body_file" -w '%{http_code}' -A "$BOT_AGENT" --max-time 60 "$BASE$1"
}

# Everything before </head>; read into a variable so grep -q never cuts a pipe short under pipefail.
head_section() {
  awk '{ end = index($0, "</head>"); if (end) { print substr($0, 1, end + 6); exit } print }' "$body_file"
}

count_in_head() {
  local head
  head="$(head_section)"
  grep -o "$1" <<< "$head" | wc -l | tr -d ' '
}

head_has() {
  local head
  head="$(head_section)"
  grep -q "$1" <<< "$head"
}

expect_status() {
  local path="$1" expected="$2" status
  if ! status="$(fetch "$path")"; then
    fail "$path transfer failed (HTTP $status)"
    : > "$body_file"
    return 1
  fi

  if [[ "$status" == "$expected" ]]; then
    pass "$path answers $status"
  else
    fail "$path answers $status, expected $expected"
  fi
}

# An indexable page: 200, a <title>, one canonical, no noindex.
expect_indexable() {
  local path="$1" before=$failures
  expect_status "$path" 200

  [[ "$(count_in_head '<title>')" == 1 ]] || fail "$path has no single <title> in <head>"
  [[ "$(count_in_head 'rel="canonical"')" == 1 ]] || fail "$path has no single canonical"
  [[ "$(count_in_head 'name="robots"')" -le 1 ]] || fail "$path has more than one robots tag"
  head_section | grep -F "rel=\"canonical\" href=\"$ORIGIN$path\"" >/dev/null || fail "$path has the wrong canonical"
  grep -Eq '<h1[ >]' "$body_file" || fail "$path has no heading in the server HTML"
  if [[ "$ORIGIN" == https://pingai.eu ]]; then
    head_has 'name="robots" content="noindex' && fail "$path says noindex"
    grep -Eiq '^x-robots-tag:.*noindex' "$headers" && fail "$path has a noindex header"
  else
    head_has 'name="robots" content="noindex' || fail "$path lacks the preview noindex tag"
    grep -Eiq '^x-robots-tag:.*noindex' "$headers" || fail "$path lacks the preview noindex header"
  fi

  if [[ $failures == "$before" ]]; then pass "$path head tags"; fi
}

# A page that must stay out of the index: the status given, one noindex, and for a 404 no canonical.
expect_unindexed() {
  local path="$1" expected="$2" before=$failures
  expect_status "$path" "$expected"

  [[ "$(count_in_head 'name="robots"')" == 1 ]] || fail "$path has $(count_in_head 'name="robots"') robots tags, expected 1"
  head_has 'name="robots" content="noindex' || fail "$path does not say noindex"

  if [[ "$expected" == 404 ]]; then
    [[ "$(count_in_head 'rel="canonical"')" == 0 ]] || fail "$path 404 carries a canonical"
  fi

  if [[ $failures == "$before" ]]; then pass "$path head tags"; fi
}

first_loc() {
  grep -o '<loc>[^<]*</loc>' "$body_file" | sed 's#</\?loc>##g' | head -n "${1:-1}"
}

path_of() {
  printf '%s' "${1#"$BASE"}" | sed -E 's#^https?://[^/]+##'
}

echo "== robots and sitemaps"
expect_status /robots.txt 200
if [[ "$ORIGIN" == https://pingai.eu ]]; then
  grep -Fxq "Sitemap: $ORIGIN/sitemap-index.xml" "$body_file" || fail "robots.txt names the wrong sitemap index"
elif grep -iq '^sitemap:' "$body_file"; then
  fail "preview advertises its sitemap"
fi

expect_status /sitemap-index.xml 200
mapfile -t sitemaps < <(first_loc 1000)
[[ ${#sitemaps[@]} -gt 0 ]] || fail "sitemap-index.xml lists no sitemaps"

index_urls="$(printf '%s\n' "${sitemaps[@]}")"
for path in /sitemap.xml /categories/sitemap.xml /products/sitemap/{0..19}.xml; do
  grep -Fxq "$ORIGIN$path" <<< "$index_urls" || fail "missing $path"
done
[[ ${#sitemaps[@]} == 22 ]] || fail "expected exactly 22 sitemap files"

check_product_file() {
  local product_path
  product_path="$(path_of "$(first_loc)")"
  if [[ "$product_path" != /products/* ]]; then
    fail "expected an offered product in the sitemap"
    return
  fi
  expect_indexable "$product_path"
  grep -Fq '"@type":"Product"' "$body_file" || fail "$product_path lacks Product markup"
  grep -Fq '"lowPrice":' "$body_file" || fail "$product_path lacks its lowest price"
  grep -Fq '€' "$body_file" || fail "$product_path lacks a euro price"
}

sampled=false
for sitemap in "${sitemaps[@]}"; do
  [[ "$sitemap" == "$ORIGIN/"* ]] || { fail "wrong sitemap host"; continue; }
  if [[ "$MODE" == deploy && "$sitemap" != */products/sitemap/* ]]; then continue; fi
  expect_status "$(path_of "$sitemap")" 200 || continue
  (( $(wc -c < "$body_file") <= 52428800 )) || fail "$sitemap exceeds 50 MB"
  grep -q '</urlset>' "$body_file" || fail "$sitemap lacks a complete URL set"
  count="$(grep -o '<loc>' "$body_file" | wc -l)"
  if [[ "$sitemap" == */products/sitemap/* && "$count" -eq 0 ]]; then continue; fi
  (( count > 0 && count <= MAX_SITEMAP_URLS )) || fail "$sitemap has $count entries"
  if [[ "$MODE" == full ]]; then first_loc "$MAX_SITEMAP_URLS" >> "$locations"; fi
  if [[ "$sitemap" == */products/sitemap/* ]]; then
    check_product_file
    sampled=true
    if [[ "$MODE" == deploy ]]; then break; fi
  fi
done
[[ "$sampled" == true ]] || fail "no offered product in any sitemap"

if [[ "$MODE" == full ]]; then
  awk -v prefix="$ORIGIN/" 'index($0,prefix)!=1 || seen[$0]++ { exit 1 }' "$locations" || fail "wrong origin or repeated URL"
else
  # The production category challenge can block unverified requests from a hosted runner.
  if [[ "$ORIGIN" != https://pingai.eu ]]; then expect_indexable /categories; fi
fi

echo "== products"
expect_unindexed "/products/$UNKNOWN_EAN" 404
expect_status /products/not-an-ean 404

echo "== unknown pages"
expect_unindexed /this-page-does-not-exist 404
expect_unindexed /updates/this-update-does-not-exist 404

echo "== category hubs"
if [[ "$MODE" == full ]]; then
  hub_path="$(grep -F "$ORIGIN/categories/" "$locations" | sed -n '1p')"
  if [[ -n "$hub_path" ]]; then
    hub_path="$(path_of "$hub_path")"
    expect_indexable "$hub_path"
    expect_status "$hub_path?page=99999" 404
    expect_unindexed "/en$hub_path" 200
  else
    fail "no populated category in the sitemap"
  fi
  expect_indexable /categories
  for slug in $(grep -o 'href="/categories/[a-z0-9-]*"' "$body_file" | cut -d '"' -f2 | sort -u); do
    grep -Fxq "$ORIGIN$slug" "$locations" || fail "linked aisle missing from sitemap: $slug"
  done
fi

echo "== chains"
expect_indexable /chains/konzum
expect_unindexed /chains/this-chain-does-not-exist 404

echo
if [[ $failures -gt 0 ]]; then
  echo "$failures check(s) failed"
  exit 1
fi

echo "all checks passed"
