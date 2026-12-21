#!/usr/bin/env bash
# Post-deploy checks for a Docker Compose install. Run from anywhere on the VM.
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BASE_URL="${BASE_URL:-http://localhost}"
cd "$APP_DIR"

fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { echo "ok: $*"; }

docker compose ps --status running >/dev/null 2>&1 || fail "compose stack is not running"
pass "compose stack running"

STATUS="$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null || true)"
[ "$STATUS" = "healthy" ] || fail "app healthcheck is '$STATUS' (expected healthy)"
pass "app container healthy"

CODE="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/login" || true)"
[ "$CODE" = "200" ] || fail "GET $BASE_URL/login returned $CODE (expected 200 via Caddy)"
pass "Caddy proxy serves /login (200)"

UID_IN_APP="$(docker compose exec -T app id -u | tr -d '\r')"
[ "$UID_IN_APP" = "1001" ] || fail "app runs as uid $UID_IN_APP (expected 1001 nextjs)"
pass "app container runs non-root (uid $UID_IN_APP)"

docker compose exec -T app node -e '
  const Database = require("better-sqlite3");
  const db = new Database(process.env.DATABASE_PATH || "/app/data/planner.db", { readonly: true });
  const counts = {
    areas: db.prepare("select count(*) c from areas").get().c,
    financeCategories: db.prepare("select count(*) c from fin_categories").get().c,
    exercises: db.prepare("select count(*) c from exercises").get().c,
    migrations: db.prepare("select count(*) c from __drizzle_migrations").get().c,
  };
  if (!counts.migrations) throw new Error("no migrations applied");
  if (counts.areas < 6) throw new Error("seeded areas missing: " + counts.areas);
  if (counts.financeCategories < 18) throw new Error("seeded finance categories missing");
  if (counts.exercises < 38) throw new Error("seeded exercises missing");
  console.log(`ok: migrations=${counts.migrations} areas=${counts.areas} categories=${counts.financeCategories} exercises=${counts.exercises}`);
'
pass "database migrated and seeded defaults present"
