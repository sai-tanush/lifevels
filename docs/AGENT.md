# Agent API

Planvell exposes a small, typed tool API so an AI agent can do what you do by hand —
read today's plan, add tasks, log habits, record spending — without ever changing
data behind your back. Phase 1 is the foundation only (tool registry, `/api/v1`,
per-user API tokens, proposals, apply, undo and an audit log); no model code lives
in this phase.

## Model

- **One registry** (`src/server/agent/`) defines every tool once with a Zod input
  schema, a scope, a risk level, a human preview, and (where possible) an undo.
  Tools call the existing Planvell services, never raw SQL, so XP, streaks, budgets
  and revalidation behave exactly like the UI.
- **Read tools** (`risk: read`) execute immediately and are logged as `applied`.
  The audit row keeps only a `{ tool, count }` summary; the full result is returned
  in the HTTP response and not stored.
- **Write tools** (`risk: write`) create a `proposed` row with a preview. Nothing is
  written to tasks/habits/journal/gym until you press **Apply** in the browser.
- **Money tools** (`risk: money`) also create a proposal, and can **never** be
  applied automatically by a token, even when the token has auto-apply enabled.
- **Browser applies, tokens propose.** A bearer token can create proposals, but
  only a signed-in browser session (cookie) can apply, reject and undo. A token
  explicitly created with **auto-apply** may run `write` tools directly, and may
  apply a pending `write` proposal **created by that same token**; it never applies
  another token's or chat/browser proposal, and it can never apply `money` tools. A
  model can never confirm its own money proposal.

### Risk levels

| Risk | Execution | Auto-apply |
|---|---|---|
| `read` | Runs immediately, logged `applied` | n/a |
| `write` | Proposal; waits for browser Apply | Only with an auto-apply token |
| `money` | Proposal; waits for browser Apply | **Never** |

### v1 tools

| Tool | Scope | Risk | Input (JSON) |
|---|---|---|---|
| `list_today` | any of `tasks:read`, `habits:read`, `journal:read`, `money:read` | read | `{}` — due/overdue tasks, habit status, journal written?, wins, today's spend; returns only allowed sections and lists the rest in `omitted` |
| `list_tasks` | `tasks:read` | read | `{ status?, dueDate?, overdue?, search?, limit? }` |
| `add_task` | `tasks:write` | write | `{ title, dueDate?, priority?, description? }` |
| `complete_task` | `tasks:write` | write | `{ task }` (fuzzy title match) |
| `reschedule_task` | `tasks:write` | write | `{ task, dueDate }` |
| `list_habits` | `habits:read` | read | `{}` |
| `log_habit` | `habits:write` | write | `{ habit, value?, date? }` (yes/no defaults to `1`) |
| `add_journal` | `journal:write` | write | `{ text }` — appends to today's entry, never overwrites |
| `add_win` | `journal:write` | write | `{ text }` |
| `list_accounts` | `money:read` | read | `{}` |
| `list_categories` | `money:read` | read | `{ type? }` |
| `add_expense` | `money:write` | money | `{ amount, account, category, date?, note? }` |
| `add_income` | `money:write` | money | `{ amount, account, category, date?, note? }` |
| `get_month_summary` | `money:read` | read | `{ month? }` (`YYYY-MM`, defaults to this month) |
| `list_workouts_recent` | `gym:read` | read | `{ limit? }` |
| `log_workout` | `gym:write` | write | `{ exercise, sets: [{ reps, weightKg? }] }` |

Input notes:

- `amount` is a decimal **rupee** number, greater than 0, at most 2 decimal places,
  hard-capped at `1,00,00,000`. It is converted once to integer paise in
  `src/server/agent/money.ts`.
- Dates accept `YYYY-MM-DD` or `today`, `tomorrow`, `yesterday`, resolved in your
  Settings timezone.
- Names (accounts, categories, habits, tasks) are resolved server-side,
  case-insensitively; an exact match wins, a single partial match is accepted, and
  more than one match returns `{ status: "ambiguous", field, query, candidates }`
  instead of guessing. Unknown exercise names return an error with close matches
  and are never auto-created.
- No delete tools, no bulk edits, no account/auth/settings/integration tools. The
  registry test fails if any name outside the v1 allowlist is registered.

Previews have the shape `{ title, lines[], risk }`. Undo snapshots are stored in
`agent_actions.undo_json`; undo is available for 24 hours after apply for actions
that can be undone (created task/transaction/win, habit log, journal append,
completion and reschedule). `log_workout` is not undoable and says so.

## Proposal, apply and undo flow

1. `POST /api/v1/actions` with `{ tool, input, requestText?, force? }`.
   - Read tool: runs immediately, returns the action with `status: "applied"` and `result`.
   - Write/money tool: validates and resolves names, stores a `proposed` row with a
     preview, returns `{ id, status: "proposed", preview, ... }`. Domain tables are
     untouched.
2. A browser session calls Apply (in Settings → Agent access, or
   `POST /api/v1/actions/{id}/apply` with the session cookie). The stored input is
   re-validated against current state and the tool runs; `result_json` and
   `undo_json` are stored and status becomes `applied`. A failed re-validation
   marks the row `failed` with the reason.
3. `reject` marks a proposal `rejected`. `undo` restores the previous state through
   the same service paths the UI uses, for 24 hours after apply; anything not
   undoable returns a plain `409`.
4. Apply, reject and undo claim their row atomically (`proposed` → `applying` →
   `applied`, `applied` → `undoing` → `undone`, `proposed` → `rejected`) before
   running tool code, so concurrent requests execute at most once. A stuck
   `applying` row older than 5 minutes becomes `failed` on apply and in the daily
   cleanup. Tool errors mark `failed`; unexpected retryable errors restore
   `proposed`/`applied`.
5. Idempotency: `fingerprint = sha256(tool + normalized input + local date)`. If a
   `proposed`, `applying` or `applied` row with the same fingerprint exists in the
   last 10 minutes, `POST /api/v1/actions` returns `409` with `{ error, duplicateOf }`
   instead of creating another proposal. Pass `"force": true` to bypass. Duplicate
   check and proposal insert are one transaction, so concurrent calls (including
   auto-apply) create and execute only once.

Rows store `source` (`chat` | `mcp` | `api`), `request_text` (truncated to 500
characters), the parsed input, preview, result, status, fingerprint, undo snapshot,
optional token id and timestamps. A daily per-user job expires `proposed` rows after
24 hours and deletes rows older than 90 days.

## Tokens and scopes

Create tokens in **Settings → Agent access** (`/settings/agent`).

- Format `pvl_` + 32 random bytes base64url. Only the SHA-256 hash and the first 8
  characters (prefix) are stored. **The token is shown once**; copy it then.
- Maximum 10 active tokens per user. Optional expiry: 30, 90, 365 days or never.
- Revoking is immediate. Revoked, expired, unknown and disabled-user tokens all get
  the same `401` body.
- Scopes are grouped by area: `tasks`, `habits`, `money`, `journal`, `gym`, each
  `read` or `write` (e.g. `tasks:read`, `money:write`). Choose only what the agent
  needs. A tool requires all scopes listed in the table above; one scope check
  (`assertToolScopes` in `src/server/agent/registry.ts`) guards every route and tool.
- Auto-apply is **off by default**. When on, it only auto-runs `write` tools; money
  tools always wait for your approval.

## HTTP API

Base: `/api/v1`. Auth: `Authorization: Bearer pvl_...` for tokens, or the normal
signed-in session cookie. Every response is JSON with `Cache-Control: no-store` and
errors use `{ "error": { "code": "...", "message": "..." } }`. Any client-sent
`x-planvell-user` header is ignored; the user database is always resolved from the
authenticated token or cookie via `runWithUserDb`.

| Method & path | Purpose |
|---|---|
| `GET /api/v1/tools` | Tool names, descriptions, scopes, risk, JSON input schema — filtered to your token's scopes |
| `POST /api/v1/actions` | Run a read tool or create a proposal (or auto-apply a write tool with an auto-apply token) |
| `GET /api/v1/actions?status=&limit=&offset=` | Your own actions, newest first, paginated |
| `GET /api/v1/actions/{id}` | One action (input, preview, result, timestamps) |
| `POST /api/v1/actions/{id}/apply` | Browser session only; auto-apply token for `write` tools only |
| `POST /api/v1/actions/{id}/reject` | Browser session only |
| `POST /api/v1/actions/{id}/undo` | Browser session only, within 24 hours |

Rate limits (fixed 60-second windows): 60 requests/minute per token (or session),
and 20 proposals/minute per token. Exceeding either returns `429` with `Retry-After`.

Cookie-authenticated non-GET requests must be same-origin: `/api/v1` requires an
`Origin` matching the request host or `APP_URL` (or `Sec-Fetch-Site: same-origin`)
and returns `403` otherwise. Bearer requests are not ambient credentials and are
exempt from the Origin check.

### Curl examples

```bash
TOKEN="pvl_your_token_here"
BASE="http://localhost:4120"

# See the tools this token can call.
curl -s "$BASE/api/v1/tools" -H "Authorization: Bearer $TOKEN"

# Read today's overview (executes immediately).
curl -s -X POST "$BASE/api/v1/actions" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"tool":"list_today","input":{}}'

# Propose a task (nothing is written yet).
curl -s -X POST "$BASE/api/v1/actions" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"tool":"add_task","input":{"title":"Call the bank","dueDate":"tomorrow"},"requestText":"remind me tomorrow"}'

# Propose an expense (always needs browser approval).
curl -s -X POST "$BASE/api/v1/actions" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"tool":"add_expense","input":{"amount":250.50,"account":"HDFC Savings","category":"Food","note":"Lunch"}}'

# List your recent actions.
curl -s "$BASE/api/v1/actions?status=proposed&limit=20" -H "Authorization: Bearer $TOKEN"
```

Applying, rejecting and undoing from the API requires the browser session cookie:

```bash
curl -s -X POST "$BASE/api/v1/actions/<id>/apply" -b "planner_session=<cookie>"
curl -s -X POST "$BASE/api/v1/actions/<id>/undo" -b "planner_session=<cookie>"
```

## Security rules

- Scope enforcement lives in one function used by every route and tool.
- Tokens are never logged or returned after creation; only their hash and prefix are
  stored, and lookup compares hashes with `timingSafeEqual`.
- A proposal is not a change: write and money tools touch no domain table until
  Apply. Money tools can never be auto-applied. Cookie mutations also require a
  same-origin `Origin` (or `Sec-Fetch-Site: same-origin`), while bearer tokens are
  exempt. Read tool results are never stored in full in the audit log.
- Cross-user isolation comes from the per-user database: tokens resolve their own
  user id and every operation runs inside `runWithUserDb(openUserDb(userId), ...)`.
  A token for user A can never read or alter user B's rows.
- Applied changes are logged in the user's own database (`agent_actions`), and the
  Settings page shows recent actions with a detail view and undo.
- `AGENT_ENABLED=false` turns the feature off: `/api/v1/*` returns `404` and the
  Settings page/nav entry is hidden.

## Environment knobs

| Variable | Default | Meaning |
|---|---|---|
| `AGENT_ENABLED` | `true` | Set to `false` (also `0`, `off`, `no`) to return `404` on `/api/v1` and hide `Settings → Agent access` |

## Tests

- Unit (`vitest`): `src/server/agent/*.test.ts`, `src/server/system/api-tokens.test.ts`,
  `src/server/jobs/agent-actions-job.test.ts` — every tool happy path, validation,
  ambiguity, paise conversion, scope matrix, token lifecycle, fingerprints, apply
  re-validation, undo, auto-apply boundaries, purge/expire job and cross-user
  isolation.
- E2E: `e2e/39-agent-api.spec.ts` — create a token in Settings, propose over HTTP,
  apply in the browser, see the task/expense appear, undo, revoke → `401`, audit
  table and a mobile viewport check.
