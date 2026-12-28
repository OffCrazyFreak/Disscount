#!/usr/bin/env bash
# Run on the Docker host before the first production migration.
set -euo pipefail

source_db=${1:?Pass the current PostgreSQL container name}
image=$(docker inspect --format '{{.Image}}' "$source_db")
scratch=$(docker run --rm -d --network none --memory 512m --memory-swap 512m \
  --tmpfs /var/lib/postgresql/data:rw,size=256m --log-driver none \
  -e POSTGRES_HOST_AUTH_METHOD=trust "$image" -c listen_addresses='')

cleanup() {
  docker stop -t 10 "$scratch" >/dev/null
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# Wait for the final postgres process, since initdb also starts a temporary server.
for attempt in {1..60}; do
  if docker exec "$scratch" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -U postgres'; then
    break
  fi
  sleep 1
done
docker exec "$scratch" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -U postgres'

counts='select
  (select count(*) from public."user"),
  (select count(*) from public.app_user),
  (select count(*) from public.shopping_list),
  (select count(*) from public.shopping_list_item),
  (select count(*) from public.watchlist_item),
  (select count(*) from public.contact_message),
  (select count(*) from public.pinned_place),
  (select count(*) from public.pinned_store);'

live_counts() {
  docker exec "$source_db" sh -c \
    'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sh "$counts"
}

read_dump() {
  case ${2-} in
    --stdin) cat ;;
    "") docker exec "$source_db" sh -c 'exec pg_dump --lock-wait-timeout=5s -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' ;;
    *) echo 'Expected --stdin or no second argument.' >&2; return 1 ;;
  esac
}

before=$(live_counts)
if ! read_dump "$@" | docker exec -i "$scratch" sh -c '
  exec pg_restore --exit-on-error --no-owner --no-acl -U postgres -d postgres 2>"$PGDATA/restore.log"
'; then
  echo 'Could not restore the dump. Check the source, archive and temporary space.' >&2
  exit 1
fi

restored=$(docker exec "$scratch" psql -XAt -v ON_ERROR_STOP=1 -U postgres -c "$counts")
after=$(live_counts)
if [[ "$before" != "$after" ]]; then
  echo 'Source counts changed during the drill. Retry in a quiet window.' >&2
  exit 1
fi
if [[ -z "$before" || "$restored" != "$before" ]]; then
  echo 'The restored counts differ from the source.' >&2
  exit 1
fi
echo 'Legacy database restored. Counts match for the auth user table and seven app tables.'
