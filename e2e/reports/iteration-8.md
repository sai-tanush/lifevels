# Testing iteration 8 — performance with large data + backup/export integrity

## Summary

- Seeded a 3-year dataset (1,096 days) in `./data/perf.db` via `scripts/perf/seed-heavy.ts`:
  6,000 transactions, 1,100 workouts (14,762 sets), 3,000 tracker logs, 900 daily entries,
  2,000 tasks, 40 goals, 2,404 xp events (32,802 total rows).
- Built production (`npm run build`) and measured the requested pages on port 4790 with
  `scripts/perf/measure.ts` (Playwright + installed Chrome, 3 runs each, median, cache disabled,
  service workers blocked). TTFB is `responseStart - requestStart`; full load is `loadEventEnd`.
- No page exceeded the 800 ms TTFB flag threshold (slowest was `/gym/records` at 93 ms before /
  118 ms after). No app query or index change was needed.
- Found and fixed one export security bug: exports included integration tokens (and push
  subscription keys). Shared JSON/CSV exports now omit those secret columns while keeping every
  table and matching row counts.
- Backup round trip passes end to end: API backup → download → copy to a fresh DB path →
  integrity check + all table counts/totals match → production server starts on the restored DB
  and serves matching key counts/totals.

## Performance

Dataset: `DATABASE_PATH=./data/perf.db`, server on `http://127.0.0.1:4790`
(`APP_PASSWORD=perf`, `SESSION_SECRET` test value). `/daily` redirects to `/daily/<today>`; the
final page response was measured.

| Page | Before TTFB (ms) | Before full load (ms) | After TTFB (ms) | After full load (ms) | Flag (>800 ms TTFB) |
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

Raw medians and per-run values are saved in `scripts/perf/results-before.json` and
`scripts/perf/results-after.json`. "After" is the re-measurement on the final build; the only app
change between runs was the export redaction fix, so performance is unchanged within noise.

### Slow pages / queries

None of the pages flagged (>800 ms TTFB), so no query timing logs, indexes, or query changes were
required. Hot path for future attention is `/gym/records` (~90–120 ms TTFB) and the analytics
Overview tab (~45–50 ms TTFB), both comfortably below the threshold on this dataset.

## Fixes

- `src/server/jobs/export.ts`: shared exports now exclude sensitive columns:
  `integrations.tokens_encrypted` and `push_subscriptions.p256dh` / `auth`. JSON and CSV exports
  still include every table with the same row counts; full DB backups keep the encrypted
  integration state so a restore stays connected.
- `scripts/perf/measure.ts`: retries the navigation-timing read when a client-side navigation
  replaces the execution context (seen on `/daily`'s redirect).

## Backup round trip

Covered by `src/server/jobs/export-integrity.test.ts` and `e2e/21-iteration8.spec.ts`:

- Triggered a backup via `POST /api/backups` (same endpoint as Settings → Data → "Download DB
  backup now"), downloaded it via `GET /api/backups/planner-YYYY-MM-DD.db`, copied the bytes to a
  fresh temporary DB path.
- `PRAGMA integrity_check` = `ok`; all table row counts and key totals (transaction expense and
  income sums, budget limits, savings contributions, xp) matched the live DB.
- Started a production server (`next start`) on the restored copy at a different port: `/dashboard`
  returned 200 and `/api/export/json` from the restored server matched the live key row counts and
  money totals.
- e2e seed data has zero finance rows by default; the round-trip test inserts unique
  transaction/budget/savings/workout rows first and verifies those exact nonzero totals on the
  restored server.

## Export integrity

Covered by `src/server/jobs/export-integrity.test.ts` and `e2e/21-iteration8.spec.ts`:

- JSON export: contains every SQLite app table (34 tables) and each table's exported row count
  equals `SELECT COUNT(*)` from the DB.
- CSV zip: exactly one `<table>.csv` per table, every CSV has a header and row count equal to the
  DB, including quoted commas/quotes/newlines in notes.
- Money remains integer paise in both JSON and CSV (`amount_paise`, `limit_paise`), and sums match
  the DB totals.
- Integration tokens and push subscription secrets do not appear anywhere in the JSON or CSV;
  the full DB backup still contains the encrypted token.

## Verification

- `npx tsc --noEmit` — pass
- `npm run lint` — pass (0 warnings/errors)
- `npm run build` — pass
- `npm test` — 20 files / 135 tests passed
- `npx playwright test e2e/21-iteration8.spec.ts --project=desktop` — 3 passed (auth setup + 2 tests)

Note: the first build attempt hit a transient Google Fonts response whose URL had no font file
extension (`/l/font?kit=...`), which trips Next's font loader; a retry (and the final build)
fetched the normal `.woff2` CSS and passed with no repo workaround.
