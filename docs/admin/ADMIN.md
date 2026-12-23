# Super-admin panel

The owner account (`users.role = 'owner'`) has a separate, metadata-only admin area at
`/admin`. It answers who uses Planvell, what fails and what the owner changes — never what
anyone wrote.

## Access model

- **Owner only.** `getAdminUser()` returns the signed-in active user only when their role is
  `owner`; a member, a disabled owner and a signed-out visitor get `null`.
- **Pages and layouts** call `requireSuperAdmin()`, which calls `notFound()` for anyone else,
  so non-owners get a plain 404 with no hint that `/admin` exists.
- **Server actions** call `assertSuperAdminAction()`, which throws the typed
  `AdminNotFoundError` (`"Not found."`).
- **`/api/admin/**`** calls `requireAdminRoute(request)`, returning a plain 404 `Response` with
  `Cache-Control: no-store` for non-owners.
- **Signed-out visitors** are redirected to `/login` by middleware, like the rest of the app.
- Middleware requires a session for `/admin` and `/api/admin`, marks those paths
  `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`; the admin layout also sets
  `robots: { index: false, follow: false }`.
- There is **no impersonation** ("log in as user").

The owner-only "Admin" link appears in the account/sidebar area and in Settings → Account.

## Principles (non-negotiable)

1. **Metadata only.** Admin code never reads a user's content tables (tasks, goals, journal,
   finance, chat messages, etc.) and never calls `getDb()`. Per-user databases are never
   opened for admin screens. A unit test (`src/server/admin/privacy.test.ts`) scans
   `src/server/admin/**` and `src/app/(admin)/**` and fails on any content-table import or
   `getDb()` call. Its allow-list is explicit and empty in phase 1.
2. **No secrets in lists.** Emails are masked (`j***@gmail.com`); IP addresses are stored
   truncated (IPv4 `/24`, IPv6 `/48`); user agents are reduced to a family + mobile flag.
3. **Append-only audit.** `admin_audit` has only insert and read helpers; the module exports
   no update, delete or purge functions (asserted by a unit test).
4. **Fresh sign-in for destructive actions.** `requireRecentAuth(userId)` checks a signed
   httpOnly cookie valid for 10 minutes (`planvell_admin_reauth`), paired with the
   `ReAuthDialog` component.
5. **Retention.** Login events live 180 days, presence rows 30 days. Audit rows are kept
   forever.

## Admin area layout

`src/app/(admin)/` is its own route group with its own layout — not the Life OS shell. It has
a left sidebar on desktop, a mobile top bar with horizontally scrollable sections, and uses
the same design tokens as the rest of the app (light and dark).

The navigation list lives in one file, `src/components/admin/admin-nav.ts`:

| Section | Route | Phase 1 |
| --- | --- | --- |
| Overview | `/admin` | Live: four metadata cards + online-now list |
| Users | `/admin/users` | Guarded placeholder ("Coming in a later phase") |
| Activity | `/admin/activity` | Guarded placeholder |
| Errors | `/admin/errors` | Guarded placeholder |
| Agent logs | `/admin/agent-logs` | Guarded placeholder |
| System | `/admin/system` | Guarded placeholder |
| Audit log | `/admin/audit` | Live: search + cursor pagination, 50 per page |

The Overview card shows total users, active now (presence in the last 5 minutes), signups in
the last 7 days, and failed sign-ins in the last 24 hours with the newest failed attempts
(masked email + reason). The "Online now" list shows masked email, area, device class and
"seen N min ago".

## System tables

All admin data lives in the shared system database (`planner.system.db`), never in a user's
file. Phase 1 adds `user_presence`, `login_events` and `admin_audit`
(`drizzle-system/0005_*.sql`), plus the tables later phases will use
(`drizzle-system/0006_*.sql`):

| Table | Purpose |
| --- | --- |
| `user_presence(user_id pk, last_seen_at, area, device, updated_at)` | Last-seen area/device per user |
| `login_events(id, user_id, email_masked, method, success, reason, ip_trunc, ua_family, created_at)` | Every sign-in attempt outcome |
| `admin_audit(id, actor_id, action, target_type, target_id, detail_json, ip_trunc, created_at)` | Append-only admin action log |
| `activity_events(id, user_id, area, action, created_at)` | Metadata activity events (phase 3) |
| `activity_daily(user_id, day, area, count, updated_at pk(user_id, day, area))` | Rolled-up daily counts (phase 3) |
| `app_errors(id, fingerprint unique, source, name, message_redacted, stack_redacted, count, first_seen, last_seen, affected_users, status, resolved_at)` | Grouped redacted errors (phase 4) |
| `app_error_hits(id, error_id, user_id, at)` | Capped error occurrences (phase 4) |
| `agent_runs(id, user_id, provider, model, status, error_code, latency_ms, tool_names_json, tokens_in, tokens_out, auto_applied, created_at)` | Agent run metadata, no prompt/reply text (phase 5) |
| `job_runs_system(id, job_name, user_id, started_at, finished_at, status, message_redacted)` | System job history (phase 6) |

## Presence

- Middleware strips any client-supplied `x-planvell-path` and always sets it to the verified
  request pathname (never query strings or ids).
- Where the user is resolved in the Node layer (`getUserDb()` in `src/server/db/context.ts`),
  after the session version check, the app maps the path to a fixed area
  (`areaForPath`), classifies the device from the user agent (`deviceForUserAgent`), and
  calls `recordPresence(userId, { area, device })`.
- Area mapping: `/finance/**` → Money, `/tasks` → Tasks, `/hobbies` → Habits,
  `/calendar` → Time Map, `/gym` → Gym, `/agent` and `/api/v1` → Agent, `/settings` →
  Settings, etc. Unknown routes → Other. Only fixed labels are stored; no ids or query
  strings.
- `recordPresence` is fire-and-forget and throttled to **one write per user per 60 seconds**
  in an in-memory map. Writes are queued and batched into one transaction every 250 ms;
  errors are swallowed so presence can never slow or break a request.
- Presence is skipped for `/api/auth/**`, `/api/health`, `/health`, `/api/e2e`, `/e2e`, export,
  backup, push and integration endpoints, non-agent `/api/**` calls, and static assets.
- `getOnlineUsers(withinMs = 5 * 60_000)` returns active users seen within five minutes with
  masked emails, newest first.

## Login events

Every sign-in attempt result is recorded from Google callback, email + password login and
owner password login. The e2e test-login route is excluded.

| Column | Values |
| --- | --- |
| `method` | `google`, `password`, `owner_password` |
| `success` | boolean |
| `reason` | `ok`, `wrong_password`, `unverified`, `disabled`, `rate_limited`, `not_allowed`, `failed` |
| `email_masked` | `maskEmail(email)`, default `***` when no address is known |
| `ip_trunc` | `203.0.113.0/24`, `2001:db8:abcd::/48`, or null |
| `ua_family` | `Chrome` / `Safari` / `Firefox` / `Edge` / `Other` plus `desktop` or `mobile` |

Recording never changes what the visitor sees: wrong credentials, unknown accounts, disabled
accounts and rate limits keep their existing generic messages. Only the admin sees the
recorded reason. Failed attempts can be retried without creating a new account.

## Audit log

`recordAdminAudit({ actorId, action, targetType, targetId, detail, ip? })` appends a row. The
`detail` is deeply redacted before storage: emails are masked, JWTs/long tokens and long
digit runs are replaced with `[redacted]`, currency amounts are replaced, and keys such as
`password`, `token`, `secret`, `apiKey`, `cookie`, `payee` and `amount` are masked. The JSON
is capped at **2 KB** (oversized details become `{"truncated":true,"preview":"..."}`). There
are no update or delete helpers.

The viewer at `/admin/audit` searches by action, target (type or id) and IST date, orders
newest first, and paginates with a stable cursor at **50 rows per page**.

## Recent authentication

Destructive admin actions call `requireRecentAuth(userId)`. It verifies the signed httpOnly
cookie `planvell_admin_reauth` (HS256 JWT signed with `SESSION_SECRET`, bound to the user id,
valid for 10 minutes). `setRecentAuthCookie(userId)` writes it after a successful owner
re-authentication; it is also set on a successful owner sign-in with Google, owner password
or email + password.

`ReAuthDialog` (`src/components/admin/re-auth-dialog.tsx`) is the matching UI: it asks for the
owner's password when a credential exists (`reauthAction` verifies it, sets the cookie and
audits `admin.reauth`), otherwise renders **Sign in with Google again** using the existing
`/api/auth/google` flow.

## Retention job

`admin-retention` is a global daily system job (03:45 IST, registered beside `auth-purge`):

- deletes `login_events` older than **180 days**;
- deletes `user_presence` rows older than **30 days**;
- leaves `admin_audit` untouched (kept forever).

## What is never collected

- No task, goal, journal, chat, finance, learning, body or gym content.
- No passwords, hashes, session cookies, API tokens, OAuth tokens or keys.
- No raw IP addresses (truncated only) and no full user-agent strings.
- No full email addresses in login events or lists (masked only).
- No error payloads or stack traces in admin phase 1 tables beyond redacted fields.

## Verification

- Unit tests: `src/server/admin/*.test.ts` (guard, presence, login events, audit, recent
  auth, overview, privacy boundary) and `src/server/jobs/admin-retention.test.ts`.
- E2E: `e2e/46-admin-foundation.spec.ts` covers owner access/navigation/online self, axe on
  `/admin`, member 404s for `/admin`, `/admin/users`, `/admin/audit` and `/api/admin/**`,
  signed-out redirects, a failed login appearing in the failed card with its reason while the
  visitor message stays generic, and the 390px layout. `e2e/17-security.spec.ts` includes the
  admin API routes in its signed-out matrix.

## Screenshots

Light and dark, 1280×900 and 390×844, viewport only, captured against throwaway e2e data.

| View | Light | Dark |
| --- | --- | --- |
| Overview · 1280 | ![Overview light desktop](screenshots/overview-light-1280.png) | ![Overview dark desktop](screenshots/overview-dark-1280.png) |
| Overview · 390 | ![Overview light mobile](screenshots/overview-light-390.png) | ![Overview dark mobile](screenshots/overview-dark-390.png) |
| Audit log · 1280 | ![Audit light desktop](screenshots/audit-light-1280.png) | ![Audit dark desktop](screenshots/audit-dark-1280.png) |
| Audit log · 390 | ![Audit light mobile](screenshots/audit-light-390.png) | ![Audit dark mobile](screenshots/audit-dark-390.png) |
| Placeholder · 1280 | ![Placeholder light desktop](screenshots/placeholder-light-1280.png) | ![Placeholder dark desktop](screenshots/placeholder-dark-1280.png) |
| Placeholder · 390 | ![Placeholder light mobile](screenshots/placeholder-light-390.png) | ![Placeholder dark mobile](screenshots/placeholder-dark-390.png) |
| Member 404 · 1280 | ![404 light desktop](screenshots/member-404-light-1280.png) | ![404 dark desktop](screenshots/member-404-dark-1280.png) |
| Member 404 · 390 | ![404 light mobile](screenshots/member-404-light-390.png) | ![404 dark mobile](screenshots/member-404-dark-390.png) |

Related docs: [Authentication](../AUTH.md), [Multi-user storage](../MULTI_USER.md).
