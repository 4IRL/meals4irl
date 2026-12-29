#!/usr/bin/env bash
# Builds the production images and rehearses a deploy on throwaway data (README
# "Deployment"). Uses its own project name, ports, tags and a temporary folder, so it
# never touches backend/M4I.db or a running deployment.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PYTHON="$ROOT/backend/.venv/bin/python"
[ -x "$PYTHON" ] || { echo "smoke: backend/.venv is missing (README, \"Running locally\")" >&2; exit 1; }

WORK="$(mktemp -d)"
export M4I_DATA_DIR="$WORK/data" M4I_WEB_DIR="$WORK/web" M4I_TAG=smoke M4I_PORT=18900 SMOKE_CADDY_PORT=18901
PROJECT=meals4irl-smoke
API="http://127.0.0.1:$M4I_PORT"
SITE="http://127.0.0.1:$SMOKE_CADDY_PORT"

# SMOKE_OVERRIDE: an extra compose file, for a machine that can't apply every setting (a
# nested container, for example, may not set oom_score_adj).
COMPOSE=(docker compose -p "$PROJECT" -f "$ROOT/docker/compose.yaml" ${SMOKE_OVERRIDE:+-f "$SMOKE_OVERRIDE"})
compose() { "${COMPOSE[@]}" "$@"; }
# Files in data/ belong to the container's user, so root in a container handles them.
as_root() { docker run --rm --network none --user 0 --entrypoint sh -v "$WORK:/work" meals4irl-api:smoke -c "$1"; }
cleanup() {
	status=$?
	if [ "$status" -ne 0 ]; then compose logs --tail 20 api >&2 || true; fi
	docker rm -f "$PROJECT-caddy" >/dev/null 2>&1 || true
	compose down --timeout 5 >/dev/null 2>&1 || true
	as_root 'rm -rf /work/data /work/web' >/dev/null 2>&1 || true
	rm -rf -- "$WORK"
	exit "$status"
}
trap cleanup EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
pass() { echo "ok: $1"; }
status_of() { curl -s -o /dev/null -w '%{http_code}' "$1" || true; }
wait_healthy() {
	for _ in $(seq 60); do
		if [ "$(status_of "$API/healthz")" = 200 ]; then return 0; fi
		sleep 0.5
	done
	fail "the backend did not become healthy"
}
refuses_to_start() {
	if output=$(timeout 60 "${COMPOSE[@]}" run --rm --no-deps api 2>&1); then
		fail "$1: the backend started"
	fi
	grep -q "Refusing to start" <<<"$output" || fail "$1: no clear message: $output"
	pass "$1 is refused"
}

mkdir -p "$WORK/web"
if [ "${SMOKE_SKIP_BUILD:-}" != 1 ]; then compose --profile publish build --quiet; fi

contents=$(docker run --rm --entrypoint sh meals4irl-api:smoke -c 'find /app -name "*.db*" -o -name "*.env*" -o -name .claude -o -name .venv -o -name tests')
[ -z "$contents" ] || fail "the image holds files it must not: $contents"
pass "no database, .env, .claude, venv or tests in the image"

if output=$(compose run --rm --no-deps api true 2>&1); then fail "a missing data folder was accepted"; fi
grep -q "does not exist" <<<"$output" || fail "a missing data folder: no clear message: $output"
[ ! -e "$M4I_DATA_DIR" ] || fail "the missing data folder was created"
pass "a missing data folder is refused"

as_root 'install -d -m 700 -o 10001 -g 10001 /work/data'
refuses_to_start "a missing database"
# shellcheck disable=SC2016 # the container's shell expands it
as_root '[ -z "$(ls -A /work/data)" ]' || fail "the refused start left a file behind"
as_root 'touch /work/data/M4I.db && chown 10001:10001 /work/data/M4I.db'
refuses_to_start "an empty database"
as_root 'rm /work/data/M4I.db'

# The trial before the real data moves, and setting it aside (README, "Trying it on sample data").
sample() { compose run --rm --no-deps api python -m scripts.create_sample_database; }
sample >/dev/null 2>&1 || fail "the sample database was not created"
if sample >/dev/null 2>&1; then fail "the sample data replaced a database"; fi
compose up -d api >/dev/null 2>&1
wait_healthy
compose down --timeout 5 >/dev/null 2>&1
as_root 'mkdir /work/data/sample && mv /work/data/M4I.db* /work/data/sample/'
pass "the app runs on sample data, which is then set aside"

# The database move, from a stand-in for the laptop's database.
(cd "$ROOT/backend" && M4I_DB_PATH="$WORK/laptop.db" "$PYTHON" - <<'PY'
from fastapi.testclient import TestClient
from app import app
with TestClient(app) as client:
    client.post("/room", json={"name": "Smoke test room"}).raise_for_status()
PY
) 2>/dev/null
(cd "$ROOT/backend" && "$PYTHON" -m scripts.copy_database "$WORK/laptop.db" "$WORK/move.db") >"$WORK/sent.txt"
as_root 'chown 10001:10001 /work/move.db'
move() { compose run --rm --no-deps -v "$WORK/move.db:/move.db:ro" api python -m scripts.copy_database /move.db /data/M4I.db; }
move >"$WORK/received.txt" 2>/dev/null
diff "$WORK/sent.txt" "$WORK/received.txt" || fail "the row counts differ after the move"
if move >/dev/null 2>&1; then fail "a second move overwrote the database"; fi
pass "the database moved: $(tail -1 "$WORK/received.txt")"

compose up -d api >/dev/null 2>&1
wait_healthy
compose run --rm web >/dev/null 2>&1
docker run -d --name "$PROJECT-caddy" --network host -e SMOKE_CADDY_PORT -e M4I_PORT \
	-v "$ROOT/docker/Caddyfile.smoke:/etc/caddy/Caddyfile:ro" -v "$M4I_WEB_DIR:/web:ro" caddy:2 >/dev/null
for _ in $(seq 40); do if [ "$(status_of "$SITE/")" = 200 ]; then break; fi; sleep 0.25; done

grep -q '<div id="root">' <<<"$(curl -fsS "$SITE/")" || fail "the site does not serve the frontend"
script=$(curl -fsS "$SITE/" | grep -o '/assets/[^"]*\.js' | head -1)
[ "$(status_of "$SITE$script")" = 200 ] || fail "the frontend's script is missing"
grep -q '"database":"ok"' <<<"$(curl -fsS "$SITE/api/healthz")" || fail "/api does not reach the backend"
grep -q 'Smoke test room' <<<"$(curl -fsS "$SITE/api/rooms/")" || fail "/api does not serve the moved data"
pass "the site and /api work behind Caddy"

for path in /data/M4I.db /M4I.db /backend/M4I.db /../data/M4I.db /%2e%2e/data/M4I.db; do
	curl -s --path-as-is -o "$WORK/download" "$SITE$path"
	if [ "$(head -c 15 "$WORK/download")" = "SQLite format 3" ]; then fail "$path serves the database"; fi
done
pass "the database can't be downloaded"

bound=$(docker port "$(compose ps -q api)" 8000)
[ "$bound" = "127.0.0.1:$M4I_PORT" ] || fail "the backend listens on $bound"
pass "the backend listens on loopback only"
[ "$(compose exec -T api python -c 'import time; print(time.tzname[0])')" = EST ] || fail "the container's clock is not on household time"
pass "the container uses household time"

curl -fsS -X POST -H 'Content-Type: application/json' -d '{"name":"Added on the server"}' "$SITE/api/room" >/dev/null
compose down --timeout 5 >/dev/null 2>&1
compose up -d api >/dev/null 2>&1
wait_healthy
grep -q 'Added on the server' <<<"$(curl -fsS "$SITE/api/rooms/")" || fail "data was lost with the container"
pass "data survives a new container"

compose exec -T api python -m scripts.copy_database /data/M4I.db /data/M4I.db.bak --replace >/dev/null
compose stop api >/dev/null 2>&1
for script in migrate_unit_strings rebuild_product_table rebuild_pantryitem_table rebuild_recipe_mealplan_tables clean_stacked_meal_slots; do
	compose run --rm --no-deps api python -m "scripts.$script" >"$WORK/script.txt" 2>&1 || fail "$script: $(cat "$WORK/script.txt")"
done
pass "the migration scripts act on the deployed database"
echo "smoke test passed"
