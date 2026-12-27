#!/usr/bin/env bash
# Deletes this site's page copies at Cloudflare, because a copy from the previous release asks for
# script files the new one no longer has. Reads APP_URL, CLOUDFLARE_ZONE_ID and CLOUDFLARE_PURGE_TOKEN.
set -uo pipefail

if [ -z "${CLOUDFLARE_PURGE_TOKEN:-}" ] && [ -z "${CLOUDFLARE_ZONE_ID:-}" ]; then
  echo "This environment has no Cloudflare settings, so it keeps no page copies to clear."
  exit 0
fi

if [ -z "${CLOUDFLARE_PURGE_TOKEN:-}" ] || [ -z "${CLOUDFLARE_ZONE_ID:-}" ]; then
  echo "::error::Only one of CLOUDFLARE_PURGE_TOKEN and CLOUDFLARE_ZONE_ID is set, so old page copies stay up. Set both."
  exit 1
fi

host="${APP_URL#*://}"
host="${host%%[/:]*}"

# By host and not by tag, because a release from before the page copies marks none of its pages.
body="$(jq -nc --arg host "$host" '{hosts: [$host]}')"

for attempt in 1 2 3; do
  answer="$(curl --silent --max-time 20 \
    --request POST "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/purge_cache" \
    --header "Authorization: Bearer $CLOUDFLARE_PURGE_TOKEN" \
    --header "Content-Type: application/json" \
    --data "$body")"

  if jq -e '.success == true' >/dev/null 2>&1 <<<"$answer"; then
    echo "Cleared the page copies of $host."
    exit 0
  fi

  echo "Attempt $attempt failed: $(jq -c '.errors' 2>/dev/null <<<"$answer")"
  if [ "$attempt" -lt 3 ]; then
    sleep 15
  fi
done

echo "::error::The release is live, but Cloudflare may still serve pages of the previous one. Clear them in Cloudflare (Caching, Configuration, Custom Purge, Hostname: $host)."
exit 1
