# Admin · Errors (phase 4)

Grouped application errors for the super admin. Everything stored and shown here is
metadata and **redacted** text — never raw user content, secrets, emails, tokens,
amounts or URL query strings.

## What is captured

| Capture point | File | `source` |
| --- | --- | --- |
| Route handlers, RSC renders and server actions via Next `onRequestError` | `src/instrumentation.ts` → `src/server/admin/errors/capture.ts` | `route`, `server_action` |
| Job failures in `runRecordedJob` and the scheduler wrapper | `src/server/jobs/scheduler.ts` | `job` |
| Email outbox rows that become permanently `dead` | `src/server/email/outbox.ts` | `email` |
| Browser errors via `window` `error` / `unhandledrejection` and `error.tsx` boundaries | `src/components/admin/error-beacon.tsx`, `src/app/(lifeos)/layout.tsx`, `src/app/(lifeos)/error.tsx`, `src/app/error.tsx` | `client` |
| Reserved for agent failures | `ERROR_SOURCES` in `src/server/admin/errors/record.ts` | `agent` |

All captures go through `captureServerError()` / `recordError()`. Errors are grouped by
`fingerprint(source, name, message, topFrame)` after normalising numbers, hex addresses
and UUIDs, so repeated failures from different users, ids or line numbers collapse into
one row. `recordError()` never throws into the calling request, job or email path.

`onRequestError` in `src/instrumentation.ts` calls a Node-only capture hook installed by
`register()` on `globalThis`. Keeping the hook off the static import graph means the
edge instrumentation bundle never tries to bundle `better-sqlite3`.

## Redaction

`redact(text)` in `src/server/admin/errors/redact.ts` replaces:

- emails (including localhost domains), bearer/basic credentials and API keys/tokens;
- JWT and JWT-like tokens, known provider token prefixes and long opaque tokens;
- long digit runs, card-like groups and UUIDs;
- money amounts (`₹1,200`, `Rs. 1,50,000.00`, `$99.99`, `1200.50`, `1,250`, `500 INR`);
- URL query strings, fragment tokens and URL credentials.

Messages are capped at 2 KB, stacks at 8 KB and names at 120 characters. The optional
`route` passed to `recordError` is stripped of query/fragment and stored as the first
line of the redacted stack (`Route: /path`), since `app_errors` has no dedicated route
column.

### Grouping and storage

`recordError()` upserts `app_errors` by fingerprint and writes occurrence rows to
`app_error_hits` (capped at 200 hits per error). `affected_users` counts distinct stored
user ids from hits. `count` increments on every occurrence.

**Storm control:** a global fixed 1-minute window allows 50 full writes (upsert + hit).
After that, known fingerprints only increment `count` (and reopen a resolved error), and
unknown fingerprints are dropped. `resetErrorStormControl()` is exported for tests.

**Regression:** resolving stamps `resolved_at`. If a resolved error recurs, `recordError()`
sets `status` back to `open` while keeping `resolved_at`, which the UI renders as
`Regressed`. Manually reopening clears `resolved_at`.

**Retention:** the daily `admin-retention` job now also deletes errors that have been
`resolved` for more than 30 days (and their hits). Open/ignored errors and the audit log
are kept.

## Client beacon: `POST /api/errors`

- Public endpoint: **no cookies or session are required**; middleware exempts `/api/errors`.
- If a valid session cookie is present it is used only to attribute the hit to a user.
- Bodies are hard-capped at **4 KB** (`content-length` and streaming read), JSON only.
- Payload: `{ name?, message, stack?, route? }`; stored with source `client`.
- Rate limited per IP (30/min) and per signed-in user (20/min) via `auth_attempts`;
  over-limit returns `429` with `Retry-After`.
- Bot user agents are ignored with `204` before parsing/rate limiting.
- Bad JSON or invalid payload → `400`; oversize → `413`; accepted → `202 { ok: true }`.
- The same `redact()` runs on server-side capture, so neither path can store a raw
  email, token, amount or query string.

`ErrorBeacon` is mounted in the Life OS layout and listens to `error` and
`unhandledrejection`; `error.tsx` boundaries also mount it with the caught error. Reports
are sent with `fetch(..., { keepalive: true })` and fit under the 4 KB body cap.

## Admin views

### `/admin/errors` (grouped list)

- Newest activity first, up to 200 groups.
- Columns: error name + redacted message, source, status (with `Regressed`), count,
  affected users, last seen (IST).
- Filters: status (`all` / `open` / `resolved` / `ignored`), source, range
  (`all` / `24h` / `7d` / `30d`).
- Summary tiles for open, resolved, ignored and total groups.

### `/admin/errors/[id]` (detail)

- Summary: status/regressed, source, fingerprint, first/last seen, resolved at,
  occurrences and affected-user count.
- Redacted message and stack (with route line when captured).
- Hourly sparkline of occurrences over the last 24 hours from recorded hits.
- Affected users with masked emails (`j***@example.com`), each linking to
  `/admin/users/<id>` for the user detail page; anonymous hits show an empty state.
- `Resolve`, `Ignore` and `Reopen` buttons run guarded server actions
  (`src/server/admin/errors/actions.ts`) that write an `admin_audit` row
  (`error.resolve`, `error.ignore`, `error.reopen`, target `app_error`). Non-owners get
  the standard admin 404/`AdminNotFoundError` and cannot mutate or audit.

## Test-only trigger

`/e2e/error-lab` renders client and server-action error triggers and returns 404 unless
`E2E_ALLOW_TEST_LOGIN=1`. It exists only for the e2e suite and is excluded from presence.

## Screenshots

Captured from the e2e error-lab data at 1280×900 and 390×844 viewports, light and dark,
all under 150 KB.

| View | Light | Dark |
| --- | --- | --- |
| Grouped list · desktop 1280 | ![List light desktop](screenshots/errors/errors-list-1280-light.png) | ![List dark desktop](screenshots/errors/errors-list-1280-dark.png) |
| Grouped list · mobile 390 | ![List light mobile](screenshots/errors/errors-list-390-light.png) | ![List dark mobile](screenshots/errors/errors-list-390-dark.png) |
| Regressed error detail · desktop 1280 | ![Detail light desktop](screenshots/errors/error-detail-1280-light.png) | ![Detail dark desktop](screenshots/errors/error-detail-1280-dark.png) |
| Regressed error detail · mobile 390 | ![Detail light mobile](screenshots/errors/error-detail-390-light.png) | ![Detail dark mobile](screenshots/errors/error-detail-390-dark.png) |

## Tests

Unit tests live next to the modules in `src/server/admin/errors/`:

- `redact.test.ts` — redaction matrix: emails, bearer/API/JWT tokens, money in all forms,
  URL queries/fragments/credentials, long digits/cards/UUIDs, ordinary text preserved.
- `fingerprint.test.ts` — stability across numbers/UUIDs/whitespace and frame extraction.
- `record.test.ts` — grouping, affected users, hit cap 200, storm control (50 full writes
  then count-only/drop, new minute resets), resolved recurrence, never-throw, purge.
- `queries.test.ts` — filters, masked affected users, sparkline buckets, regressed flag.
- `beacon.test.ts` — no-cookie accept, session attribution, bad JSON, invalid payload,
  oversize (body and content-length), bot ignore, IP + user rate limits.
- `actions.test.ts` — non-owner guard, owner resolve/ignore/reopen, audit rows, regression.
- `capture.test.ts` — route/action/render source mapping, user header, control-flow skip.
- `retention.test.ts` — `admin-retention` purges resolved errors after 30 days.
- Beacon route: `src/app/api/errors/route.ts`.

E2E (`e2e/49-admin-errors.spec.ts`, port 4813):

```sh
E2E_PORT=4813 npx playwright test e2e/49-admin-errors.spec.ts --workers=1
```

It opens `/e2e/error-lab`, triggers the client error twice (grouping count 2) and the
server action error once, verifies both rows and source labels, filters by source, opens
the detail (redacted message/stack, sparkline, masked affected user), resolves it
(audited), then triggers it again and checks it reopens as `Regressed`.

Verification before reporting:

```sh
npx tsc --noEmit
npm run lint
npm test
npm run build
E2E_PORT=4813 npx playwright test e2e/49-admin-errors.spec.ts --workers=1
```
