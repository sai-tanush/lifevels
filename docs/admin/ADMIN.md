# Super-admin panel

The owner account (`users.role = 'owner'`) has a separate, metadata-only admin area at `/admin`.
It answers who uses Lifevels, what fails and what the owner changes — never what anyone wrote.
This page is the index for the whole admin area and links the detailed docs:

- [Users & user controls](USERS.md)
- [Activity & overview analytics](ACTIVITY.md)
- [Errors](ERRORS.md)
- [Agent logs & kill switch](agent.md)
- [System health & controls](system.md)

## Pages

| Page         | Route                | What it shows                                                                                                                                                        |
| ------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview     | `/admin`             | Live totals, online users, engagement (DAU/WAU/MAU), sign-up/sign-in charts, device split, top areas, peak hours and retention cohorts.                              |
| Users        | `/admin/users`       | Metadata-only account list (25/page) with search, status/role/method/verified/last-seen filters, sorting and DB size.                                                |
| User detail  | `/admin/users/[id]`  | One account's profile, sign-in methods, sessions, usage, access/agent controls, API token prefixes, email and sign-in history, audit entries and the delete control. |
| Activity     | `/admin/activity`    | Live metadata feed of area/action events with user/area/action filters, pause/resume, 10-second refresh and cursor pagination.                                       |
| Errors       | `/admin/errors`      | Grouped, redacted application errors with status/source/range filters and counts.                                                                                    |
| Error detail | `/admin/errors/[id]` | One grouped error's redacted message/stack, 24-hour occurrence sparkline, affected users (masked) and resolve/ignore/reopen actions.                                 |
| Agent logs   | `/admin/agent-logs`  | Global kill switch plus metadata run stats, error codes, model/user/tool/guard breakdowns and cursor-paginated run rows (50/page).                                   |
| System       | `/admin/system`      | Demo data loader/remover, jobs, backups, storage, email outbox failures, security signals, runtime/env summary, maintenance banner, rate-limit clearing and sign-up/allowlist policy. |
| Audit log    | `/admin/audit`       | Append-only admin action history, 50/page, searchable by action, target and IST date.                                                                                |

## Access model

- **Owner only.** `getAdminUser()` returns the signed-in active user only when their role is
  `owner`; a member, a disabled owner and a signed-out visitor get `null`.
- **Pages and layouts** call `requireSuperAdmin()`, which calls `notFound()` for anyone else,
  so non-owners get a plain 404 with no hint that `/admin` exists. Every admin page also calls
  the guard directly, so adding a page without it fails the source test and route matrix.
- **Server actions** call `assertSuperAdminAction()`, which throws the typed
  `AdminNotFoundError` (`"Not found."`). Every exported async function in admin `"use server"`
  files is checked by a source-level test.
- **`/api/admin/**`** calls `requireAdminRoute(request)`, returning a plain 404 `Response` with
  `Cache-Control: no-store` for non-owners and `200 { "ok": true }` for the owner; every method
  sets `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`.
- **Signed-out visitors** are redirected to `/login` by middleware, like the rest of the app.
- Middleware requires a session for `/admin` and `/api/admin`, marks those paths
  `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`; the admin layout also sets
  `robots: { index: false, follow: false }`.
- There is **no impersonation** ("log in as user").
- The owner-only "Admin" link appears in the account/sidebar area and in Settings → Account.

## Principles (non-negotiable)

1. **Metadata only.** Admin code never reads a user's content tables (tasks, goals, journal,
   finance, chat messages, etc.) and never calls `getDb()`. Per-user databases are never
   opened for admin screens. `src/server/admin/privacy.test.ts` scans
   `src/server/admin/**`, `src/app/(admin)/**`, `src/components/admin/**` and
   `src/app/api/admin/**` for content-table imports/references and `getDb()` calls. Its
   allow-list is explicit and **empty** — there are no exceptions.
2. **No secrets in lists.** Emails are masked (`j***@gmail.com`) except on the single user
   detail page; IP addresses are stored truncated (IPv4 `/24`, IPv6 `/48`); user agents are
   reduced to a family + mobile flag. Lists never include token hashes, password hashes or
   email variables.
3. **Append-only audit.** `admin_audit` has only insert and read helpers; the module exports
   no update, delete or purge functions (asserted by a unit test). Every admin write appends
   one row with redacted detail. On `/admin/audit` and the user detail page the already-redacted
   detail JSON renders as readable key/value chips with a collapsed **Raw** toggle.
4. **Fresh sign-in for destructive actions.** `requireRecentAuth(userId)` checks a signed
   httpOnly cookie valid for 10 minutes (`lifevels_admin_reauth`), paired with the
   `ReAuthDialog` component. See the controls table below.
5. **Bounded input.** Filter and cursor strings are trimmed/capped, enum filters are
   allow-listed, raw SQL is parameterised, and every page size is capped (users 100, activity
   100, agent runs 50, audit 50, errors 200).
6. **No leakage in logs.** Admin error logging runs messages through the redactor or logs a
   fixed line; no admin log line writes an email, token, hash or secret.

## Admin area layout

`src/app/(admin)/` is its own route group with its own layout — not the Life OS shell. It has
a left sidebar on desktop, a mobile top bar with horizontally scrollable sections, and uses
the same design tokens as the rest of the app (light and dark). Navigation lives in
`src/components/admin/admin-nav.ts`.

## System tables and retention

All admin data lives in the shared system database (`planner.system.db`), never in a user's
file. The admin also reads account/operational tables from the same system database.

| Table              | Purpose                                                                             | Retention                                               |
| ------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `user_presence`    | Last-seen time, fixed area label and device class per user                          | 30 days (`admin-retention`)                             |
| `login_events`     | Every sign-in outcome with masked email, method, reason, truncated IP and UA family | 180 days (`admin-retention`)                            |
| `admin_audit`      | Append-only record of admin actions with redacted detail                            | Kept forever                                            |
| `activity_events`  | Metadata activity events: user id, area, action, timestamp                          | 90 days (`admin-retention`)                             |
| `activity_daily`   | Per-user/day/area rolled-up action counts                                           | 90 days (`admin-retention`)                             |
| `app_errors`       | Grouped redacted application errors and status                                      | Resolved errors purged after 30 days; open/ignored kept |
| `app_error_hits`   | Capped occurrence rows per error (user id + time, no payload)                       | Capped at 200 per error; removed with the error         |
| `agent_runs`       | Metadata-only assistant run rows (no prompts, replies, tool args/results)           | 90 days (`admin-retention`)                             |
| `job_runs_system`  | Global job run history with redacted message                                        | Kept (latest shown per job)                             |
| `users`            | Account identity, role, status, versions, scheduled deletion and timestamps         | Account lifecycle                                       |
| `user_credentials` | Password credential presence/hash                                                   | Account lifecycle                                       |
| `api_tokens`       | Agent API token prefixes/scopes/status (never hashes in admin output)               | Account lifecycle                                       |
| `email_outbox`     | Transactional email queue and delivery status (variables never read by admin)       | Queue lifecycle                                         |
| `auth_attempts`    | Fixed-window rate-limit counters                                                    | Window expiry or manual clear                           |
| `system_settings`  | Maintenance banner, sign-up policy, kill switch and per-user admin overrides        | Kept                                                    |

The daily `admin-retention` job runs at 03:45 IST and is the single place these admin
retention windows are enforced.

## Controls and recent auth

Every control is guarded by `assertSuperAdminAction()` (non-owners get `{ error: "Not found." }`)
and writes one `admin_audit` row on success.

| Control / action                                                                                                                                                       | Action name                                                                                        | Audit action                                                                                                                                                                                                              | Recent auth                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Delete user (`deleteUserAction`)                                                                                                                                       | System row + tokens + credential + DB file removed, `account_deleted` queued; typed email required | `user.delete`                                                                                                                                                                                                             | **Yes**                                                      |
| Agent kill switch (`setAgentKillSwitchAction`)                                                                                                                         | Blocks chat, `/api/v1` and MCP globally                                                            | `agent.kill_switch.enable` / `.disable`                                                                                                                                                                                   | **Yes**                                                      |
| Clear rate limits (`clearRateLimitAction`)                                                                                                                             | Clears fixed-window keys by IP prefix, email or all                                                | `system.rate_limit.clear`                                                                                                                                                                                                 | **Yes**                                                      |
| Maintenance banner (`updateBannerAction`)                                                                                                                              | Sanitized plain-text banner for every Life OS page                                                 | `system.banner.set` / `.clear`                                                                                                                                                                                            | **Yes**                                                      |
| Sign-up policy (`saveSignupPolicyAction` / `resetSignupPolicyAction`)                                                                                                  | Overrides mode and `MAX_USERS`, or returns to env defaults                                         | `system.signup_policy.save` / `.reset`                                                                                                                                                                                    | **Yes**                                                      |
| Allowlist (`inviteEmailAction` / `removeAllowlistEmailAction`)                                                                                                         | Adds/removes an allowlisted email                                                                  | `system.signup_policy.invite` / `.remove`                                                                                                                                                                                 | **Yes**                                                      |
| Run job now (`runJobAction`)                                                                                                                                           | Runs a registered global job (5/minute/admin)                                                      | `system.job.run`                                                                                                                                                                                                          | **Yes**                                                      |
| Load demo data (`loadDemoDataAction`)                                                                                                                                  | Seeds/replaces tagged sample rows in the system DB only; no per-user DB files                      | `admin.demo.seed`                                                                                                                                                                                                         | **Yes**                                                      |
| Remove demo data (`removeDemoDataAction`)                                                                                                                              | Deletes only demo-tagged rows; real accounts/rows and audit history stay                           | `admin.demo.remove`                                                                                                                                                                                                       | **Yes**                                                      |
| Retry email (`retryEmailAction`)                                                                                                                                       | Re-queues a failed/dead outbox row                                                                 | `system.email.retry`                                                                                                                                                                                                      | **Yes**                                                      |
| Error triage (`resolveErrorAction` / `ignoreErrorAction` / `reopenErrorAction`)                                                                                        | Reversible status change on a grouped error                                                        | `error.resolve` / `.ignore` / `.reopen`                                                                                                                                                                                   | No (still owner-only + audited)                              |
| User detail access/agent controls (disable/enable, sign out everywhere, resend verification, send password reset, revoke token(s), auto-apply and daily-cap overrides, cancel scheduled deletion) | Metadata/account changes; each has its own confirmation sheet; cancelling a scheduled deletion requires recent auth | `user.disable`, `user.enable`, `user.sign_out_everywhere`, `user.resend_verification`, `user.send_password_reset`, `user.revoke_api_token`, `user.revoke_all_api_tokens`, `user.agent_auto_apply`, `user.agent_daily_cap`, `user.deletion_cancel` | No (owner-only + audited; delete and cancel scheduled deletion use recent auth) |

Re-authentication verifies the owner before storing the 10-minute `lifevels_admin_reauth`
cookie. `ReAuthDialog` offers a password field when the owner has a stored credential or the
server has `APP_PASSWORD` / `APP_PASSWORD_HASH`, and **Confirm with Google** whenever Google
sign-in is configured; when both are possible it shows both. With neither password option, an
owner who signs in with Google sees only **Confirm with Google**. The password path
(`reauthAction`) checks the stored credential or configured owner password, allows five wrong
passwords per owner per 15 minutes, and records `admin.reauth` with `method: "password"`. The
Google path links to `/api/auth/google?next=<admin page>&reauth=1`, requires a signed-in owner
at start, reuses the existing OAuth state/PKCE cookie with `prompt=login`, restricts `next` to a
safe `/admin/**` path, and in the callback verifies the returned verified Google account matches
the same owner user id and email before setting the cookie and recording `admin.reauth` with
`method: "google"`. A different Google account, a non-owner session or an unsafe `next` is
refused (with an error back on the admin page where applicable) and never sets the cookie. A
successful owner sign-in also sets the cookie. See [USERS.md](USERS.md) and [system.md](system.md)
for each control's effect and refusal cases.

## Demo data (testing only)

`/admin/system` has a **Demo data** section, marked "For testing only, remove before launch", with
**Load demo data** and **Remove demo data** buttons. Each button opens a typed-free confirmation
dialog describing the plain effect; loading says "Adds 12 sample members and their activity. Real
accounts are never touched." Both server actions require `assertSuperAdminAction()`, the 10-minute
recent-auth cookie, Zod validation and write a real `admin.demo.seed` / `admin.demo.remove` audit
row. While demo rows exist, every admin page shows a **Demo data is loaded** banner at the top with
a link back to the section. On the Overview, when there are no real users beyond the owner and no
demo data, a small hint card shows the same **Load demo data** action.

The service lives in `src/server/admin/demo/`:

- `seedAdminDemoData()` builds a deterministic set from a fixed seed (relative to now) and replaces
  any previous demo set inside one system-DB transaction, so seeding twice does not duplicate rows.
- `removeAdminDemoData()` deletes only rows tagged with a `demo-` user id or `demo-` key/fingerprint
  prefix (and clears the user lookup and DB-size caches).
- `getAdminDemoStatus()` returns `{ loaded, counts }` for the section and banner.

The set is 12 fake members with varied last-seen times and sign-in history (3 online now, one
disabled, a few unverified), 30 days of weekday/hour-shaped activity across all areas, sign-ups
spread over 30 days, login events with masked addresses/IPs and every failure reason, 9 grouped
redacted errors (open/resolved/ignored plus one regressed), 18 agent runs across two
providers/models with ok/error/capped outcomes and latencies, system job runs including a failure,
and sent/failed/dead outbox rows with empty variables.

**Safety and exact marking.** Fake users have `demo-` ids, `<name>@demo.lifevels.invalid` emails
and non-existent `dbPath`s under the users directory; nothing opens or creates their database
files. They have no credentials or Google identity and never sign in (blocked by domain prefix,
no-credential checks, flow guards and `openUserDb`). Every seeded row in `user_presence`,
`login_events`, `activity_events`, `activity_daily`, `app_errors`/`app_error_hits`, `agent_runs`,
`job_runs_system` and `email_outbox` carries a demo user id or `demo-` key prefix. Demo accounts
are excluded from `MAX_USERS` and real-user owner-delete counts, from `listActiveUsers()` /
`forEachUserDb()` per-user job loops, from per-user backups, and from the email sender/retry/enqueue
paths (demo outbox rows are already terminal and are skipped even if forced back to pending). The
seeding/removal audit rows are real and are kept by removal.

## Kill switch and maintenance banner

- **Kill switch:** stored in `system_settings` under `agent_kill_switch`; when on, chat,
  `/api/v1/**` and `/api/mcp` return the plain message `The assistant is turned off right now.`
  (`isAgentDisabled()` fails open if settings cannot be read). The switch lives on
  `/admin/agent-logs`, requires recent auth and is audited. See [agent.md](agent.md).
- **Maintenance banner:** stored in `system_settings` under `maintenance_banner` as sanitized
  plain text (scripts/styles/HTML stripped, whitespace collapsed, max 200 characters) and
  shown at the top of every Life OS page for signed-in users. Saving/clearing requires recent
  auth and is audited with only presence and length in the detail. See [system.md](system.md).

## How to recover if locked out

- **Owner identity:** the owner is the account whose email matches `OWNER_EMAIL`, or the first
  address in `ALLOWED_EMAILS` when `OWNER_EMAIL` is unset. Set your Google address there, add
  it to the Google OAuth test users/consent screen if needed, and restart. If no owner exists
  yet, the next sign-in with that address adopts the owner role.
- **Owner password fallback:** set `APP_PASSWORD` (or `APP_PASSWORD_HASH`) in `.env` and
  restart; use the collapsed **Owner password** section on `/login`. This signs in as the
  existing owner without Google. It is intended as a recovery/self-hosting path.
- **Last-owner safety:** the admin cannot disable the last active owner and cannot delete the
  owner while other accounts exist, so the admin UI cannot lock the owner out.
- **Session / admin problems:** `SESSION_SECRET` must remain stable across restarts or all
  sessions and recent-auth cookies become invalid (sign in again). Every admin page still
  renders the Overview for the owner after a fresh sign-in.

## What is never collected

- No task, goal, journal, note, chat, finance, learning, body, gym or other per-user content.
- No passwords, password hashes, session cookies, API token hashes, OAuth tokens or keys.
  Lists show only token names/prefixes; the user detail page never shows a hash or key.
- No raw IP addresses (truncated to `/24` or `/48` only) and no full user-agent strings.
- No full email addresses in login events or lists (masked only); full emails appear only on
  the single user detail page.
- No error payloads or stack traces beyond the redacted `message_redacted` and
  `stack_redacted` fields (emails, tokens, amounts, query strings and long identifiers
  replaced before storage).
- No prompts, assistant replies, tool arguments, tool results, provider base URLs or API keys
  in agent logs.
- No email template variables (`variables_json`) in the outbox admin views or user detail.
- No environment values on the System page; env check messages are sanitized and values
  redacted.

## Screenshots

Final screenshots with representative demo data (`scripts/admin-demo-data.ts`, written to a
throwaway temp database) are in `docs/admin/screenshots/final/`. All are full-page WebP images
under 150 KB at 1280×900 and 390×844, light and dark.

| Page         | Light · 1280                                                               | Dark · 1280                                                              | Light · 390                                                              | Dark · 390                                                             |
| ------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Overview     | ![Overview light 1280](screenshots/final/overview-light-1280.webp)         | ![Overview dark 1280](screenshots/final/overview-dark-1280.webp)         | ![Overview light 390](screenshots/final/overview-light-390.webp)         | ![Overview dark 390](screenshots/final/overview-dark-390.webp)         |
| Users        | ![Users light 1280](screenshots/final/users-light-1280.webp)               | ![Users dark 1280](screenshots/final/users-dark-1280.webp)               | ![Users light 390](screenshots/final/users-light-390.webp)               | ![Users dark 390](screenshots/final/users-dark-390.webp)               |
| User detail  | ![User detail light 1280](screenshots/final/user-detail-light-1280.webp)   | ![User detail dark 1280](screenshots/final/user-detail-dark-1280.webp)   | ![User detail light 390](screenshots/final/user-detail-light-390.webp)   | ![User detail dark 390](screenshots/final/user-detail-dark-390.webp)   |
| Activity     | ![Activity light 1280](screenshots/final/activity-light-1280.webp)         | ![Activity dark 1280](screenshots/final/activity-dark-1280.webp)         | ![Activity light 390](screenshots/final/activity-light-390.webp)         | ![Activity dark 390](screenshots/final/activity-dark-390.webp)         |
| Errors       | ![Errors light 1280](screenshots/final/errors-light-1280.webp)             | ![Errors dark 1280](screenshots/final/errors-dark-1280.webp)             | ![Errors light 390](screenshots/final/errors-light-390.webp)             | ![Errors dark 390](screenshots/final/errors-dark-390.webp)             |
| Error detail | ![Error detail light 1280](screenshots/final/error-detail-light-1280.webp) | ![Error detail dark 1280](screenshots/final/error-detail-dark-1280.webp) | ![Error detail light 390](screenshots/final/error-detail-light-390.webp) | ![Error detail dark 390](screenshots/final/error-detail-dark-390.webp) |
| Agent logs   | ![Agent logs light 1280](screenshots/final/agent-logs-light-1280.webp)     | ![Agent logs dark 1280](screenshots/final/agent-logs-dark-1280.webp)     | ![Agent logs light 390](screenshots/final/agent-logs-light-390.webp)     | ![Agent logs dark 390](screenshots/final/agent-logs-dark-390.webp)     |
| System       | ![System light 1280](screenshots/final/system-light-1280.webp)             | ![System dark 1280](screenshots/final/system-dark-1280.webp)             | ![System light 390](screenshots/final/system-light-390.webp)             | ![System dark 390](screenshots/final/system-dark-390.webp)             |
| Audit log    | ![Audit light 1280](screenshots/final/audit-light-1280.webp)               | ![Audit dark 1280](screenshots/final/audit-dark-1280.webp)               | ![Audit light 390](screenshots/final/audit-light-390.webp)               | ![Audit dark 390](screenshots/final/audit-dark-390.webp)               |

To regenerate final screenshots: seed a throwaway database with `scripts/admin-demo-data.ts` (it
refuses `./data/planner*.db`, allowing only `./data/e2e.db` or a temp directory), point a running
server at it, and capture with `scripts/admin-screenshots.ts`. The in-app **Load demo data** button
seeds the same kind of metadata-only set into the system database for manual checks.

Demo data screenshots (light/dark, 1280 and 390, all under 150 KB) are in
`docs/admin/screenshots/demo/`:

| View              | Light · 1280                                                              | Dark · 1280                                                             | Light · 390                                                             | Dark · 390                                                            |
| ----------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Demo data section | ![Demo section light 1280](screenshots/demo/demo-section-light-1280.webp) | ![Demo section dark 1280](screenshots/demo/demo-section-dark-1280.webp) | ![Demo section light 390](screenshots/demo/demo-section-light-390.webp) | ![Demo section dark 390](screenshots/demo/demo-section-dark-390.webp) |
| Overview · demo   | ![Overview demo light 1280](screenshots/demo/overview-light-1280.webp)    | ![Overview demo dark 1280](screenshots/demo/overview-dark-1280.webp)    | ![Overview demo light 390](screenshots/demo/overview-light-390.webp)    | ![Overview demo dark 390](screenshots/demo/overview-dark-390.webp)    |
| Users · demo      | ![Users demo light 1280](screenshots/demo/users-light-1280.webp)          | ![Users demo dark 1280](screenshots/demo/users-dark-1280.webp)          | ![Users demo light 390](screenshots/demo/users-light-390.webp)          | ![Users demo dark 390](screenshots/demo/users-dark-390.webp)          |

## Verification

- **Unit/source:** `security-surface.test.ts` parses admin pages, API routes and `"use server"`
  actions to require guards; `privacy.test.ts` enforces the empty content-boundary allow-list;
  `hardening.test.ts` feeds hostile `%`, `_`, quote and 10 KB inputs through every admin query
  and checks page caps, redaction and log leakage; action tests cover Zod validation, audit
  rows and recent-auth requirements; `src/app/(admin)/admin/system/actions.test.ts` asserts
  recent auth is required for banner, retry-email and run-job actions.
- **Demo data:** `src/server/admin/demo/demo.test.ts` covers deterministic counts, idempotence,
  exact removal leaving real rows untouched, job/MAX_USERS/backup/email safety, no sign-in and no
  per-user files; `src/app/(admin)/admin/system/demo-actions.test.ts` covers recent auth, member
  refusal, Zod validation and audit rows; `e2e/55-admin-demo.spec.ts` covers load/populated
  pages/remove, the Overview hint and banner, member 404 and axe at 1280/390 light/dark.
- **E2E:** `e2e/46`–`e2e/51` cover each page; `e2e/52-admin-security.spec.ts` walks the
  filesystem to assert every page and API route is owner-only (member 404, signed-out
  redirect/401, owner 200, no-store/noindex); `e2e/53-admin-accessibility.spec.ts` runs axe on
  every admin page at 1280 and 390 in light and dark and asserts no horizontal page overflow at
  390; `e2e/54-privacy-note.spec.ts` checks the Settings → Account privacy note and owner link;
  `e2e/63-admin-polish.spec.ts` covers audit detail chips/raw toggle, human sizes and member
  `/admin` 404 presence exclusion.
- Flake fixes: `e2e/47` uses a unique masked domain and `resetAdminState()`;
  `e2e/50` resets agent state and waits for the hydrated model form; `e2e/12` analytics spec
  stabilises custom-range/tab switching.

Related docs: [Authentication](../AUTH.md), [Multi-user storage](../MULTI_USER.md),
[Users](USERS.md), [Activity](ACTIVITY.md), [Errors](ERRORS.md), [Agent logs](agent.md),
[System](system.md).
