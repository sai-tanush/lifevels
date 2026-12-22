# Planvell testing report — final consolidated (iterations 1–10)

Date: 2026-12-21. Environment: macOS (Apple Silicon), Node v24.11.1, npm 11.6.2,
local Chrome (Playwright channel `chrome`). Final regression ran on the production build at
`E2E_PORT=4800` with a fresh `data/e2e.db`. Sources: `e2e/REPORT.md`,
`e2e/reports/iteration-7.md`, `e2e/reports/iteration-8.md`, `e2e/reports/iteration-9.md`,
and the iteration 10 runs listed below.

## Iteration summary

| # | Focus | Tests added | Results | Bugs found / fixed |
| --- | --- | --- | --- | --- |
| 1 | Initial full E2E suite (auth, dashboard, goals, tasks, daily, calendar, reviews/vision, hobbies, body, learning, finance, analytics, gym, platform, responsive) | 16 specs, desktop + mobile smoke | setup 1, desktop 34 pass / 2 fail, mobile 2 pass (37 pass, 2 fail) | Found task-delete has no Undo toast; vision area statements stale after save |
| 2 | Mobile coverage, edge cases, validation, security smoke, unit/service tests | Shared specs on mobile, `16-edge-cases`, `17-security`, Vitest suite | E2E 62 pass / 4 fail / 2 skip; Vitest 17 files, 122 tests (121 pass / 1 fail) | Fixed finance XP rule keys (budget 200, transaction 2; quick-add transaction.log); CSV import rejects non-CSV (`a095c66`, `a35f56b`). Carried undo/vision fixed later (`04c3d40`). Observed mobile sheet duplicate field ids (open) |
| 3 | Finance + gym XP consistency across views | `18-consistency.spec.ts` (2 tests) | setup 1, desktop 2 pass | None |
| 4 | Goals, streaks, timezone | `19-goals-streaks-tz.spec.ts` (5 tests), tasks timezone unit test | setup 1, desktop 5 pass; unit 1 pass | None |
| 5 | Deletion integrity + concurrency | `20-integrity.spec.ts` (5 tests), `integrity.concurrency.test.ts` (3 tests) | setup 1, desktop 5 pass; unit 3 pass | None |
| 6 | Deleted metric sources + full regression (run twice) | Goal missing-source warning test + e2e assertions | Both runs identical: 78 pass / 0 fail / 2 skip (80 total); Vitest 19 files, 132 pass | Fixed orphaned metric-source goals silently showing 0% (`e85e93c`) |
| 7 | Keyboard-only, PWA/offline, Hunter edge flows | `21-keyboard` (5), `22-pwa-offline` (3), `23-hunter-edges` (6) | setup 1, desktop 14 pass (15 total) | Fixed palette Enter swallowed in inline forms; zero-set workout awarded XP (`620b4c2`) |
| 8 | Heavy-data performance, backup round trip, export integrity | `seed-heavy.ts` + `measure.ts`, `export-integrity.test.ts` (3), `21-iteration8.spec.ts` (2) | Vitest 20 files, 135 pass; targeted e2e 3 pass (setup + 2); no page > 800 ms TTFB | Fixed exports leaking integration tokens/push keys (`70c0880`) |
| 9 | Production Docker deployment as on the VM | `24-smoke-prod.spec.ts` (2), `scripts/smoke-deploy.sh`, Playwright `E2E_BASE_URL` support | Docker build/up/proxy/restore/backup checks pass; container desktop subset 38/38; Vitest 19 files, 132 pass (report source) | Fixed Docker build OOM, image size 430→361 MB, first-boot default seeding, remote E2E targeting, two container hydration waits, stale VM runbook (`2700a2c`); seed-once flag (`2e1b2ae`) |
| 10 | Final regression, route sweep, release checklist, consolidated report | `25-route-sweep.spec.ts` (3 tests × desktop + mobile), mobile project inclusion, `.env.example` + README fixes | Vitest 20 files, 135 pass; E2E 102 pass / 0 fail / 2 skip (104 total) on two consecutive full runs; lint, tsc, build pass | No app bugs found. Fixed missing `COOKIE_SECURE` in `.env.example` and stale README seed/module notes (`a8b7cd5`) |

## Final totals (iteration 10)

### Static checks and unit tests

| Check | Result |
| --- | --- |
| `npm test` (Vitest) | **20 files, 135 tests — 135 passed, 0 failed** |
| `npm run lint` | pass (0 warnings/errors) |
| `npx tsc --noEmit` | pass |
| `npm run build` | pass (local production build; emits the pre-existing `jose` Edge Runtime `CompressionStream` warning) |

### Playwright E2E suite

Run command: `E2E_PORT=4800 npm run test:e2e`, executed twice back-to-back on the production
build (each run rebuilds, resets/seeds `data/e2e.db`, and serves on port 4800).

| Project | Passed | Failed | Skipped | Total |
| --- | ---: | ---: | ---: | ---: |
| setup | 1 | 0 | 0 | 1 |
| desktop (1280×900) | 77 | 0 | 0 | 77 |
| mobile (Pixel 7, 412×915 touch) | 24 | 0 | 2 | 26 |
| **Run total** | **102** | **0** | **2** | **104** |

- Run 1: 102 passed, 2 skipped, 0 failed (5.7m).
- Run 2: 102 passed, 2 skipped, 0 failed (5.6m), identical test outcomes.
- **Flakiness: 0.0%** — no test changed outcome across the two full runs.
- The 2 skips are intentional mobile skips inside `13-gym` (first-run awakening) and
  `14-platform` (keyboard shortcuts); both run on desktop.
- New in iteration 10: `e2e/25-route-sweep.spec.ts` runs on desktop and mobile, sweeping all
  31 Life OS routes + 4 Hunter routes in light and dark themes (`page.on("console")` +
  `pageerror` checked per route) and verifying unauthenticated redirects to `/login`.
- Suite inventory: 26 spec files (`25-route-sweep.spec.ts` added), all projects use local
  Chrome channel; mobile runs the shared core specs + responsive + route sweep.

## Bug list

| # | Bug | Found in | Status | Fixing commit |
| --- | --- | --- | --- | --- |
| 1 | Deleting a task had no Undo toast | 1 (carried in 2) | Fixed | `04c3d40` |
| 2 | Vision area statements showed stale values after Save until reload | 1 (carried in 2) | Fixed | `04c3d40` |
| 3 | Budget-kept XP awarded 10 instead of 200; finance transaction log XP used wrong reason key | 2 | Fixed | `a095c66`, `a35f56b` |
| 4 | CSV import accepted non-CSV files (`.txt` with `text/plain`) | 2 | Fixed | `a095c66` |
| 5 | Mobile sheet forms share duplicate field ids with hidden desktop form (`/body`, `/learning/[fieldId]`) | 2 (observation) | **Fixed** — per-instance ids via `React.useId()` in 10 form components; tests now select by label | post-iteration 10 |
| 6 | Goals bound to a deleted tracker showed silent 0% with no warning or repoint path | 6 | Fixed | `e85e93c` |
| 7 | Command palette swallowed Enter inside inline New task/win forms | 7 | Fixed | `620b4c2` |
| 8 | Finishing a zero-set workout awarded full workout XP | 7 | Fixed | `620b4c2` |
| 9 | JSON/CSV exports included integration tokens and push subscription keys | 8 | Fixed | `70c0880` |
| 10 | Docker `next build` OOM (`JavaScript heap out of memory`) | 9 | Fixed | `2700a2c` |
| 11 | Docker image 430 MB exceeded 400 MB target (`sharp`/`typescript` traced into standalone) | 9 | Fixed (361 MB) | `2700a2c` |
| 12 | Fresh container had migrations but no seeded defaults (seed was host-only) | 9 | Fixed | `2700a2c`, seed-once flag `2e1b2ae` |
| 13 | Playwright could not target an external/container server | 9 | Fixed (`E2E_BASE_URL`, `E2E_PASSWORD`) | `2700a2c` |
| 14 | Two container E2E hydration flakes (`14-platform` palette, `21-keyboard` finance shortcut) | 9 | Fixed | `2700a2c` |
| 15 | VM runbook was stale (manual seed, no verify/update/off-site steps) | 9 | Fixed | `2700a2c` |
| 16 | `.env.example` omitted `COOKIE_SECURE` used by auth | 10 | Fixed | `a8b7cd5` |
| 17 | README Docker section contradicted first-boot seeding; Modules section still said placeholder pages | 10 | Fixed | `a8b7cd5` |

No new application bugs were found in iteration 10.

## Performance summary (from iteration 8)

Heavy 3-year dataset (`scripts/perf/seed-heavy.ts`, 1,096 days, 32,802 rows including 6,000
transactions, 1,100 workouts / 14,762 sets, 3,000 tracker logs, 900 daily entries, 2,000 tasks,
40 goals, 2,404 XP events). Production build on port 4790, Chrome via Playwright, 3 runs per
page, median, cache disabled, service workers blocked. TTFB = `responseStart - requestStart`;
full load = `loadEventEnd`. Flag threshold was TTFB > 800 ms — no page came close.

| Page | Before TTFB (ms) | Before full load (ms) | After TTFB (ms) | After full load (ms) | Flag |
| --- | ---: | ---: | ---: | ---: | --- |
| `/dashboard` | 61 | 76 | 78 | 94 | ok |
| `/daily` | 5 | 17 | 6 | 19 | ok |
| `/goals` | 10 | 23 | 11 | 25 | ok |
| `/tasks` | 12 | 26 | 13 | 27 | ok |
| `/finance` | 8 | 28 | 16 | 37 | ok |
| `/finance/transactions` | 8 | 22 | 13 | 28 | ok |
| `/analytics?range=year&tab=overview` | 45 | 59 | 51 | 64 | ok |
| `/analytics?range=year&tab=goals` | 9 | 22 | 10 | 25 | ok |
| `/analytics?range=year&tab=habits` | 27 | 41 | 31 | 51 | ok |
| `/analytics?range=year&tab=body` | 14 | 29 | 17 | 31 | ok |
| `/analytics?range=year&tab=learning` | 19 | 33 | 23 | 40 | ok |
| `/analytics?range=year&tab=finance` | 11 | 24 | 13 | 26 | ok |
| `/analytics?range=year&tab=gym` | 14 | 27 | 26 | 44 | ok |
| `/analytics?range=year&tab=mood` | 10 | 23 | 13 | 26 | ok |
| `/gym` | 38 | 51 | 46 | 61 | ok |
| `/gym/records` | 93 | 114 | 118 | 189 | ok |

Slowest TTFB was `/gym/records` at 118 ms after the export-redaction fix; Overview tab ~51 ms.
No query or index changes were needed. Raw medians are in `scripts/perf/results-before.json`
and `scripts/perf/results-after.json`.

## Deployment verification summary (from iteration 9)

Local Docker daemon (Docker 29.2.1, Compose v5.1.0), clean checkout state, arm64 build on
Apple Silicon; VM is `linux/amd64` and uses the same commands/tags.

| Check | Result |
| --- | --- |
| `docker compose build` from clean state | pass |
| Image size (`t9-app`) | 361 MB (was 430 MB; target ≤ 400 MB) |
| `docker compose up -d` with `.env` | pass; `app` healthy, `caddy` starts after `app` |
| Caddy `:80` → app proxy (`GET /login`) | 200 via Caddy (`Via: 1.1 Caddy`) |
| Container user | `uid=1001(nextjs) gid=1001(nodejs)` non-root |
| Migrations on first boot | pass (`__drizzle_migrations` = 4 rows) |
| Seeded defaults on first boot | 6 areas, 18 finance categories, 38 exercises, 3 trackers, 1 quest template, 3 settings |
| Login flow | pass (auth setup + E2E tests) |
| Boot time | ~6.0 s from `docker compose up -d` to `app` healthy |
| Restart with existing DB | clean logs, migrations no-op, no re-seed |
| Persistence (`down` → `up -d`) | tasks 20 → 20, goals 2 → 2, backups retained |
| Backup via API (`POST /api/backups`) | `planner-2026-12-21.db` written to host `./data/backups` |
| `scripts/smoke-deploy.sh` against stack | all checks pass |
| E2E against container (fresh volume, port 8081) | 38/38 (setup 1 + desktop 37) |
| `24-smoke-prod.spec.ts` against Compose/Caddy on `:80` | pass (create task/tracker, reload, backup) |

Issues fixed are bugs #10–#15 above.

## Release checklist

| Item | Status | Evidence |
| --- | --- | --- |
| Fresh DB boot seeds defaults once | ✅ | Iteration 10 manual production boot on `/tmp/yp-t10-fresh/planner.db`: boot 1 applied 4 migrations, logged `Seed complete` (6 areas, 18 categories, 38 exercises, 3 trackers, 1 quest template, 3 settings), set `system.seeded_at`, `/login` returned 200. After deleting the `Relationships` area and restarting, boot 2 logged no seed, areas stayed at 5, `system.seeded_at` remained, `/login` 200. |
| Login / logout | ✅ | `e2e/01-auth.spec.ts` (4 tests: wrong password, login redirect, protected return, logout clears session) passed on both full runs. |
| All 31 Life OS + 4 Hunter routes return 200 when logged in | ✅ | `e2e/25-route-sweep.spec.ts` verified all 35 routes at desktop and mobile, light and dark (both runs). |
| All 35 routes redirect to `/login` when logged out | ✅ | `25-route-sweep` unauthenticated test passed desktop + mobile (both runs). |
| No console errors on any route (desktop + mobile, light + dark) | ✅ | `25-route-sweep` collects `page.on("console")` type `error` + `pageerror` per route; zero errors reported in all 4 project/theme combinations. |
| PWA installable | ✅ | `22-pwa-offline` (manifest fields/components, 192/512 icons 200 image/png, SW registers/activates/controls, offline fallback + recovery) and `14-platform` manifest/SW checks passed on both runs; `manifest.ts` declares standalone, start_url `/dashboard`, any + maskable icons. Not verified via an actual OS install prompt. |
| Backups job registered | ✅ | `src/server/jobs/registry.ts` registers `nightly-backup` (`30 2 * * *` Asia/Kolkata); boot log prints `[jobs] Scheduler started with 5 job(s) in Asia/Kolkata.` covering nightly-backup, daily-rollover, quest-resolve, calendar-sync, reminders. Backup API/round trip covered by `21-iteration8` and `24-smoke-prod`. |
| `.env.example` documents every env var used in code | ✅ | Grep of `process.env.*` in `src/` lists `APP_PASSWORD`, `APP_PASSWORD_HASH`, `SESSION_SECRET`, `COOKIE_SECURE`, `DATABASE_PATH`, `BACKUP_DIR`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` — all 12 now present (`COOKIE_SECURE` added in `a8b7cd5`). Framework vars (`NODE_ENV`, `NEXT_PHASE`, `NEXT_RUNTIME`) and test/script-only vars (`E2E_*`, `BASE_URL`, `PERF_OUT`) are not app config. |
| No secrets committed | ✅ | Targeted grep for `sk-`, `ghp_`, `github_pat_`, `AIza`, `AKIA`, PEM private keys, `xox*`, JWT/eyJ patterns across tracked files (excluding lockfile) returned no matches; `git ls-files` has no `.env`, `*.db`, `e2e/.auth` or report artifacts; `.gitignore` excludes env files, DBs and `.auth`. |
| README run + deploy instructions accurate | ✅ | Updated Docker section to first-boot auto-migrate/seed (with `system.seeded_at` guard), local-dev note, and Modules section (all modules implemented). Deploy steps match iteration 9 verified Docker/Caddy flow and `scripts/smoke-deploy.sh`. |
| Lint, typecheck, build, unit tests | ✅ | `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` (20 files / 135 tests) all pass in iteration 10. |
| Full E2E regression ×2, zero flakiness | ✅ | Two consecutive full runs: 102 passed / 0 failed / 2 skipped (104 total) each. |

## Known limitations

- **Duplicate form ids in mobile sheets.** On `/body` and `/learning/[fieldId]` the hidden
  desktop form (`hidden md:block`) stays mounted while the mobile `ResponsiveSheet` opens,
  rendering identical ids (`body-*`, `session-*`). Label association inside the open sheet
  resolves to the hidden input. Flows work and tests scope selectors to the sheet; screen
  readers/tap-on-label still affected. Tracked as bug #5 (open).
- **Automated PWA check only.** Manifest/icons/service worker are verified over HTTP; an
  actual Android/iOS install prompt and push delivery require real devices and VAPID keys.
- **External integrations.** Google Calendar OAuth, calendar sync and Web Push delivery are
  covered at the configuration/validation/security level, not against live Google/push
  services (no credentials in test env).
- **Build warning.** `next build` warns that `jose` uses `CompressionStream` /
  `DecompressionStream` in the Edge Runtime (middleware). Harmless today (JWT signing works
  in all tests) but worth revisiting if middleware grows.
- **`next start` + standalone.** The production Docker image runs the standalone server;
  `npm run start` locally prints a warning that it does not use the standalone output. Works
  for local regression but Docker is the supported deployment path.
- **Mobile coverage scope.** The mobile project runs core flow specs + responsive + route
  sweep (26 tests); desktop-only specs (`02`, `03`, `06`, `07`, `12`, `16`–`24`) are not
  executed on mobile, and the 2 intentional skips remain.
- **Docker architecture.** Iteration 9 built an arm64 image locally; the Ubuntu VM builds
  native `linux/amd64` with the same compose/tags (not re-built in iteration 10).
- **Test environment dependency.** E2E requires local Chrome channel, a writable `data/`,
  and ~6 minutes per full run; route sweep adds ~26 s per theme per project.
- **Transient build note (iteration 8).** One build hit a transient Google Fonts CSS response
  without a font file extension; retry succeeded. No repo workaround is in place.

## Recommended follow-ups

1. ~~Fix duplicate ids in mobile sheets~~ Done after iteration 10: form ids are now unique per
   instance (`React.useId()`), and the learning specs select fields by label (19/19 affected tests pass).
2. Add a dedicated test for `seedDefaultsOnFirstBoot` (seed once, restart no-op, deleted
   area not restored) so the iteration 10 manual verification is automated.
3. Add the full Playwright suite (or at least the route sweep + smoke) to CI in
   `ops/ci.yml`; current CI runs lint, tsc, unit, migrate/seed, build, and Docker build only.
4. Re-verify the route sweep against the Docker stack via `E2E_BASE_URL` (the sweep currently
   resolves dynamic ids from the local `data/e2e.db`).
5. Perform a real-device PWA install + push notification check with VAPID keys before wide use.
6. Consider a quieter `jose` import path for middleware or suppress the Edge warning once
   the auth implementation stabilizes.
7. Keep `scripts/smoke-deploy.sh` and README deploy checklist in sync if the Docker
   layout or env vars change.
