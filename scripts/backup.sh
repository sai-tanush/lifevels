#!/usr/bin/env bash
# Host-side SQLite backup for Year Planner.
#
# Runs outside the app container, e.g. from the host's crontab:
#   30 2 * * * /opt/year_planner/scripts/backup.sh >> /var/log/year-planner-backup.log 2>&1
#
# Uses sqlite3's online .backup when available, or falls back to the running
# app container's better-sqlite3 backup API. Keeps the newest $KEEP copies.
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
DB_PATH="${DB_PATH:-$APP_DIR/data/planner.db}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/data/backups}"
KEEP="${KEEP:-30}"
TODAY="${BACKUP_DATE:-$(TZ=Asia/Kolkata date +%F)}"

mkdir -p "$BACKUP_DIR"
DEST="$BACKUP_DIR/planner-$TODAY.db"

write_with_docker() {
  command -v docker >/dev/null 2>&1 || return 1
  [ -f "$APP_DIR/docker-compose.yml" ] || return 1
  BACKUP_DATE="$TODAY" docker compose -f "$APP_DIR/docker-compose.yml" exec -T app node -e '
    const Database = require("better-sqlite3");
    const date = process.env.BACKUP_DATE;
    const db = new Database(process.env.DATABASE_PATH || "/app/data/planner.db");
    db.backup(`/app/data/backups/planner-${date}.db`)
      .then(() => { db.close(); process.exit(0); })
      .catch((error) => { console.error(error); process.exit(1); });
  '
}

if [ ! -f "$DB_PATH" ]; then
  echo "backup: database not found at $DB_PATH" >&2
  exit 1
fi

if command -v sqlite3 >/dev/null 2>&1; then
  TMP="$BACKUP_DIR/.planner-backup-$$.tmp"
  trap 'rm -f "$TMP"' EXIT
  sqlite3 "$DB_PATH" ".timeout 5000" ".backup '$TMP'"
  mv -f "$TMP" "$DEST"
  trap - EXIT
elif write_with_docker; then
  DEST="$APP_DIR/data/backups/planner-$TODAY.db"
else
  echo "backup: need sqlite3 on the host or a running app container (docker compose)" >&2
  exit 1
fi

# Prune oldest backups beyond KEEP (filenames sort chronologically).
if [ -d "$BACKUP_DIR" ]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'planner-*.db' -print \
    | sort -r \
    | awk -v keep="$KEEP" 'NR > keep { print }' \
    | while IFS= read -r old; do
        rm -f "$old"
      done
fi

SIZE="$(wc -c < "$DEST" | tr -d ' ')"
echo "backup: wrote $DEST (${SIZE} bytes), keeping newest $KEEP"
