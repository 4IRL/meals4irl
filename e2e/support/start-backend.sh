#!/usr/bin/env bash
# Playwright webServer entry: the backend on a throwaway, freshly seeded SQLite
# file. Never the live backend/M4I.db (the lifespan seeds an empty file on boot).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DB_DIR="$ROOT/tmp/e2e"
DB="$DB_DIR/m4i-e2e.db"
LIVE="$ROOT/backend/M4I.db"
if [ "$(realpath -m "$DB")" = "$(realpath -m "$LIVE")" ]; then
  echo "e2e: refusing to use the live database $LIVE" >&2
  exit 1
fi
mkdir -p "$DB_DIR"
rm -f -- "$DB" "$DB-journal" "$DB-wal" "$DB-shm"
export M4I_DB_PATH="$DB"
cd "$ROOT/backend"
[ -x .venv/bin/uvicorn ] || { echo "e2e: backend/.venv missing; create it and install requirements/requirements.txt" >&2; exit 1; }
exec .venv/bin/uvicorn app:app --host 127.0.0.1 --port 8000
