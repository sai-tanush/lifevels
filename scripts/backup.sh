#!/usr/bin/env bash
# Host-side SQLite backup for Lifevels.
#
# Runs outside the app container, e.g. from the host's crontab:
#   30 2 * * * /opt/lifevels/scripts/backup.sh >> /var/log/lifevels-backup.log 2>&1
#
# Writes <BACKUP_DIR>/<YYYY-MM-DD>/system.db, users/<userId>.db for every user
# database and the owner database, using sqlite3's online .backup when available
# or the running app container's better-sqlite3 backup API. Keeps the newest
# $KEEP dated folders.
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
DB_PATH="${DB_PATH:-$APP_DIR/data/planner.db}"
SYSTEM_DB_PATH="${SYSTEM_DB_PATH:-${DB_PATH%.db}.system.db}"
USERS_DIR="${USERS_DIR:-${DB_PATH%.db}-users}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/data/backups}"
KEEP="${KEEP:-30}"
TODAY="${BACKUP_DATE:-$(TZ=Asia/Kolkata date +%F)}"

DEST_DIR="$BACKUP_DIR/$TODAY"
DEST_USERS="$DEST_DIR/users"

container_path() {
  case "$1" in
    "$APP_DIR"/data/*) printf '/app/data/%s' "${1#"$APP_DIR"/data/}" ;;
    *) printf '%s' "$1" ;;
  esac
}

write_with_docker() {
  local src="$1" dest="$2"
  command -v docker >/dev/null 2>&1 || return 1
  [ -f "$APP_DIR/docker-compose.yml" ] || return 1
  local csrc cdest
  csrc="$(container_path "$src")"
  cdest="$(container_path "$dest")"
  SRC="$csrc" DEST="$cdest" docker compose -f "$APP_DIR/docker-compose.yml" exec -T \
    -e SRC="$csrc" -e DEST="$cdest" app node -e '
      const Database = require("better-sqlite3");
      const db = new Database(process.env.SRC);
      db.backup(process.env.DEST)
        .then(() => { db.close(); process.exit(0); })
        .catch((error) => { console.error(error); process.exit(1); });
    '
}

backup_file() {
  local src="$1" dest="$2"
  [ -f "$src" ] || return 0
  if command -v sqlite3 >/dev/null 2>&1; then
    local tmp="$dest.tmp-$$"
    sqlite3 "$src" ".timeout 5000" ".backup '$tmp'"
    mv -f "$tmp" "$dest"
  elif write_with_docker "$src" "$dest"; then
    :
  else
    echo "backup: need sqlite3 on the host or a running app container (docker compose)" >&2
    exit 1
  fi
}

if [ ! -f "$DB_PATH" ] && [ ! -f "$SYSTEM_DB_PATH" ] && [ ! -d "$USERS_DIR" ]; then
  echo "backup: no databases found at $DB_PATH, $SYSTEM_DB_PATH or $USERS_DIR" >&2
  exit 1
fi

mkdir -p "$DEST_USERS"

if [ -f "$SYSTEM_DB_PATH" ]; then
  backup_file "$SYSTEM_DB_PATH" "$DEST_DIR/system.db"
else
  echo "backup: system database not found at $SYSTEM_DB_PATH (skipping)" >&2
fi

if [ -f "$DB_PATH" ]; then
  OWNER_ID=""
  if command -v sqlite3 >/dev/null 2>&1 && [ -f "$SYSTEM_DB_PATH" ]; then
    OWNER_ID="$(sqlite3 "$SYSTEM_DB_PATH" "select id from users where role = 'owner' limit 1;" 2>/dev/null || true)"
  fi
  OWNER_NAME="${OWNER_ID:-owner}"
  backup_file "$DB_PATH" "$DEST_USERS/$OWNER_NAME.db"
fi

if [ -d "$USERS_DIR" ]; then
  shopt -s nullglob
  for user_db in "$USERS_DIR"/*.db; do
    backup_file "$user_db" "$DEST_USERS/$(basename "$user_db")"
  done
  shopt -u nullglob
fi

# Prune oldest dated backup folders beyond KEEP (folder names sort chronologically).
if [ -d "$BACKUP_DIR" ]; then
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d \
    -name '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' -print \
    | sort -r \
    | awk -v keep="$KEEP" 'NR > keep { print }' \
    | while IFS= read -r old; do
        rm -rf "$old"
      done
fi

SYSTEM_SIZE=0
if [ -f "$DEST_DIR/system.db" ]; then
  SYSTEM_SIZE="$(wc -c < "$DEST_DIR/system.db" | tr -d ' ')"
fi
USERS_SIZE=0
USERS_COUNT=0
for f in "$DEST_USERS"/*.db; do
  [ -f "$f" ] || continue
  USERS_COUNT=$((USERS_COUNT + 1))
  size="$(wc -c < "$f" | tr -d ' ')"
  USERS_SIZE=$((USERS_SIZE + size))
done
TOTAL_SIZE=$((SYSTEM_SIZE + USERS_SIZE))
echo "backup: wrote $DEST_DIR (system ${SYSTEM_SIZE} bytes, ${USERS_COUNT} user db(s) ${USERS_SIZE} bytes, total ${TOTAL_SIZE} bytes), keeping newest $KEEP"
