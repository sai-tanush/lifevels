# Testing iteration 9 — production deployment (Docker) as on the VM

## Results

Environment: local Docker daemon (Docker 29.2.1, Compose v5.1.0), clean checkout
(`node_modules`, `.next` and `data` absent before the first `docker compose build`).

| Check | Result |
| --- | --- |
| `docker compose build` from clean clone state | pass |
| `t9-app` image size | **361 MB** (was 430 MB; target ≤ 400 MB) |
| `docker compose up -d` with `.env` | pass; `app` healthy, `caddy` started after `app` |
| Caddy `:80` → app proxy (`GET /login`) | 200 via Caddy (`Via: 1.1 Caddy`) |
| Container user | `uid=1001(nextjs) gid=1001(nodejs)` (non-root) |
| Migrations on first boot | pass (`__drizzle_migrations` = 4 rows) |
| Seeded defaults on first boot | 6 areas, 18 finance categories, 38 exercises, 3 trackers, 1 quest template, 3 settings |
| Login flow | pass (`/login` works; auth E2E setup + tests pass) |
| Boot time | **~6.0 s** from `docker compose up -d` to `app` healthy (Next.js `Ready` in 73–89 ms; includes compose recreate + health polling) |
| Restart with existing DB | boot logs clean, migrations no-op, no re-seed (seed ran only on fresh DB) |
| Persistence (`down` → `up -d`) | tasks 20 → 20, goals 2 → 2, backups retained |
| Backup via API (`POST /api/backups`) | `planner-2026-12-21.db` appeared on host in `./data/backups` |
| `scripts/smoke-deploy.sh` against the stack | all checks pass |
| `npx tsc --noEmit` | pass |
| `npm run lint` | pass |
| `npm test` (Vitest) | 19 files, 132 tests passed |

### E2E against the container

`playwright.config.ts` now reads `E2E_BASE_URL`: when set, it uses that base URL and skips
`webServer` and the local DB-reset `globalSetup` (and accepts `E2E_PASSWORD`, default `e2e`).

New `e2e/24-smoke-prod.spec.ts` creates its own data through the UI/API and never touches a
local DB file. Against a fresh temp container running the built `t9-app` image on a clean
volume (same code, port 8081), the non-DB desktop subset passed **38/38**:

```bash
docker run -d --name t9-e2e-fresh -p 8081:3000 -v /tmp/yp-e2e:/app/data --env-file .env t9-app
E2E_BASE_URL=http://localhost:8081 npx playwright test \
  e2e/01-auth.spec.ts e2e/02-dashboard.spec.ts e2e/03-goals.spec.ts e2e/04-tasks.spec.ts \
  e2e/06-calendar.spec.ts e2e/07-reviews-vision.spec.ts e2e/08-hobbies.spec.ts \
  e2e/10-learning.spec.ts e2e/14-platform.spec.ts e2e/16-edge-cases.spec.ts \
  e2e/17-security.spec.ts e2e/21-keyboard.spec.ts e2e/22-pwa-offline.spec.ts \
  e2e/24-smoke-prod.spec.ts --project=setup --project=desktop --reporter=line
```

- setup: 1 passed
- desktop: 37 passed
- `e2e/24-smoke-prod.spec.ts` also passed against the Compose/Caddy stack on `:80`
  (`E2E_BASE_URL=http://localhost`), including creating a task + tracker, reloading, and
  triggering a backup that landed on the host.

Specs that read/reset the local `./data/e2e.db` directly (`05`, `09`, `11`, `13`, `15`, `18`,
`19`, `20`, `23`, and the mobile project) were not run against the remote container because
the local DB-reset `globalSetup` does not apply to a remote DB.

## Issues found and fixed

1. **Docker build OOM** — `next build` was killed with `JavaScript heap out of memory` in the
   builder stage. Fixed by setting `NODE_OPTIONS="--max-old-space-size=4096"` in the builder.
2. **Image over 400 MB (430 MB)** — Next traced build-only/unused packages into the standalone
   bundle (`@img/sharp*`, `sharp`, `typescript`, ~46 MB in `node_modules`). Fixed with
   `outputFileTracingExcludes` in `next.config.ts`; image is now **361 MB**. The app does not
   use `next/image`.
3. **Seed defaults relied on host `npm ci && npm run db:seed`** — a fresh container had
   migrations but no areas/categories/exercises. Extracted the seed data into
   `src/server/db/seed.ts` (`seedDefaults`), kept `scripts/seed.ts` as a thin wrapper, and
   call `seedDefaultsOnFirstBoot()` from `src/instrumentation.ts` after migrations. It only
   runs when the `areas` table is empty, so restarts leave user edits alone and existing
   databases are not re-seeded.
4. **Playwright could not target an external/container server** — added `E2E_BASE_URL`
   (skips `webServer` and `globalSetup`) and `E2E_PASSWORD` in `playwright.config.ts`,
   `e2e/auth.setup.ts`, `e2e/01-auth.spec.ts`, `e2e/21-keyboard.spec.ts`.
5. **Two production-container E2E flakiness fixes** — `14-platform` (palette opened before
   hydration on the dashboard) and `21-keyboard` finance quick-add now wait for
   `networkidle` after navigation before sending keyboard shortcuts.
6. **VM runbook was stale** (manual host seed, no verification/update/off-site steps) —
   rewrote README **Deploy to VM** as a tested checklist (Docker install, clone, `.env`,
   compose up, verification, firewall, optional Tailscale, HTTP→HTTPS, update
   `git pull && docker compose up -d --build`, optional host cron + Litestream/rsync) and
   added `scripts/smoke-deploy.sh` (health, Caddy `/login`, non-root uid, migration/seed
   counts).

## Notes / remaining

- Local Docker built an arm64 image on this Apple Silicon host; on the Ubuntu VM
  `docker compose up -d --build` builds the native `linux/amd64` image with the same tags.
- Data and backups in `./data` (host bind mount) were kept; the Compose stack was stopped
  with `docker compose down` (no `-v`).
- No open deployment bugs.
