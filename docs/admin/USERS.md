# Admin · Users, user detail and controls (phase 2)

Metadata-only admin for accounts. Nothing here opens a user's SQLite database or reads a
per-user content table: every list, counter and detail field comes from the shared system
database, `stat()` of the user's database file, or the existing delete path.

## Routes

| Route               | Access                                      | Purpose                                                                                              |
| ------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `/admin/users`      | active `owner` only (others get a 404)      | Server-paginated list (25/page) with search, filters and sorting                                     |
| `/admin/users/[id]` | active `owner` only (unknown ids get a 404) | Profile, methods, sessions, tokens, email history, sign-in attempts, agent counters, audit, controls |

Both pages call `requireSuperAdmin()` and render inside the existing admin shell. The path is
dynamic (`force-dynamic`) and no-store.

## List — `/admin/users`

- **Columns:** masked email (link to detail), name, status, verified, sign-in methods, last seen +
  current area/device (presence; “Online” when seen in the last 5 minutes), created date (IST),
  DB size. On screens narrower than `xl` the table becomes a stacked two-column list so there is
  never horizontal overflow at 390px.
- **Pagination:** cursor-based, 25 per page. Cursors are base64url JSON `{sort, value, id}` and
  only apply to the matching sort; a bad cursor is ignored. “Newest” resets the cursor.
- **Search:** `q` matches the full email or name server-side; the list output only contains the
  masked email (`j***@example.com`) and never the full address.
- **Filters:** `status=active|disabled`, `role=owner|member`, `method=google|password|both`,
  `verified=yes|no`, `lastSeen=24h|7d|30d|never` (based on the later of `last_login_at` and
  presence `last_seen_at`).
- **Sort:** `sort=created` (default, newest), `lastSeen` (most recent first, never-seen last),
  `dbSize` (largest first, missing files last).
- **DB size:** `stat()` of `users.db_path` plus its `-wal` journal (never opens the file;
  `-shm` is excluded), cached in memory for 60 seconds. Missing files show “Not created yet”.
  `resetDbSizeCache()` exists for tests.

### Sign-in methods inference (assumption)

The system schema has no separate auth-provider column. Methods are inferred from metadata:
a password credential means password; a Google profile image (`users.image`) means Google. So
`password` = credential + no image, `both` = credential + image, `google` = no credential.
A Google account that later sets a password is shown as password-only unless it has an image.
Documented here rather than changing `src/server/system/schema.ts`.

## Detail — `/admin/users/[id]`

- **Profile:** full email (visible on this page only), name, id, role, status, created, sign-in
  methods, email-verified date, session version, DB size, presence/last seen, last login.
  A scheduled account deletion shows a `Deletion scheduled for <date>` status chip; the same
  metadata chip appears beside the status in the users list. Both come from
  `users.deletion_scheduled_at` and never open a user database.
- **Access controls**, **Agent controls**, **API tokens**, **Delete user** — see below.
- **API tokens:** name, prefix only (`pvl_…`), scopes, created, last used, status
  (active/revoked/expired), auto-apply flag. `token_hash` is never selected or returned.
- **Email history:** from `email_outbox` for the user: template, status, queued/sent time,
  attempts. No `variables_json` and no recipient address.
- **Recent sign-in attempts:** from `login_events` matching the user id, plus failed attempts
  recorded only by masked email: masked email, method, outcome/reason, browser family, truncated
  IP (`/24` or `/48`). No raw IPs or user agents.
- **Agent usage:** counters from `agent_runs` (total runs, runs last 7 days, auto-applied, tokens
  in/out, last run). Zeros show an empty state (“No agent runs recorded yet.”) so later phases
  can fill the table gracefully.
- **Admin audit entries:** last 25 `admin_audit` rows with `target_type = 'user'` and
  `target_id = <id>`: action, time, actor label, and the already-redacted detail JSON rendered
  as readable key/value chips with a collapsed **Raw** toggle.

## Controls

Every control is a client button that opens a confirm sheet in plain words stating the effect,
then runs a server action. All actions are Zod-validated, guarded by `assertSuperAdminAction()`
(non-owners get `{ error: "Not found." }`), return `{ ok?: boolean; error?: string }`, refuse
self-targeting, and write one `admin_audit` row (`target_type: "user"`) on success with the
truncated request IP when available. Deleting an account additionally requires the 10-minute
recent-auth cookie (see the delete row below); the reversible account controls are owner-only
and audited after a normal owner sign-in. Final screenshots live in
`docs/admin/screenshots/final/` (see [ADMIN.md](ADMIN.md)).

| Control                 | Action                           | Effect                                                                                                                                                                                                              | Refusals                                                                                  |
| ----------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Disable account         | `disableUserAction`              | `status = disabled`, bumps `session_version`, clears user cache; sign-in refused and existing sessions die                                                                                                          | self, last active owner, already disabled, member caller                                  |
| Enable account          | `enableUserAction`               | `status = active`; they can sign in again                                                                                                                                                                           | self, already active, member caller                                                       |
| Sign out everywhere     | `signOutEverywhereAction`        | `bumpSessionVersion` + cache clear; every device is signed out                                                                                                                                                      | self, member caller                                                                       |
| Resend verification     | `resendUserVerificationAction`   | Issues a fresh 24h `verify_email` token (old links invalidated) and queues the email                                                                                                                                | verified user, disabled user, no email configured, self, member                           |
| Send password reset     | `sendUserPasswordResetAction`    | Issues a fresh 60m `password_reset` token and queues the email                                                                                                                                                      | no password credential (Google-only), disabled user, no email configured, self, member    |
| Revoke one token        | `revokeUserApiTokenAction`       | Sets `revoked_at`; audit records only the prefix                                                                                                                                                                    | unknown/already revoked token, token of another user, self, member                        |
| Revoke all tokens       | `revokeAllUserApiTokensAction`   | Revokes every non-revoked token; audit records the count                                                                                                                                                            | no tokens, self, member                                                                   |
| Agent auto-apply off/on | `setUserAgentAutoApplyOffAction` | Writes/deletes `system_settings` key `user:<id>:agent_auto_apply_off`                                                                                                                                               | self, member                                                                              |
| Set/remove daily cap    | `setUserAgentDailyCapAction`     | Writes/deletes `user:<id>:agent_daily_cap` (integer 1–1000; `null` clears)                                                                                                                                          | out of range, non-integer, self, member                                                   |
| Delete user             | `deleteUserAction`               | Requires recent auth + typed target email; uses `deleteUserAccount()` (existing path: system row, credential, auth tokens, API tokens, cache, DB files); queues `account_deleted` email; writes `user.delete` audit | missing/expired recent auth, empty/mismatched email, self, owner with other users, member |
| Cancel scheduled deletion | `cancelScheduledDeletionAction` | Requires recent auth; clears `users.deletion_scheduled_at`; writes `user.deletion_cancel` audit (masked email only) | missing/expired recent auth, no scheduled deletion, self, member |

Admins cannot schedule a deletion from the admin area; only the account owner can do that in
Settings → Account. A scheduled deletion remains a full account in admin totals and lists until
`account-purge` removes it. An admin can cancel another user's scheduled deletion from the detail
page after a fresh confirmation, and the cancel sheet states that existing sessions stay signed
out until the user signs in again. Admin actions refuse self-targets, so the owner's own detail
page shows the scheduled-deletion chip but not the cancel control; the owner cancels their own
deletion by signing in before the deadline. After the deadline, sign-in is refused for password,
Google and owner password with `This account is scheduled for deletion and can no longer be
recovered.` (logged as reason `deletion_due`) until `account-purge` removes the account.

### Delete flow and export

Before deleting, the confirm sheet offers the existing export first: it tells the admin the
existing self-service export (Settings → Account → Download my data, JSON/CSV) and asks the user
to save it first. Admin code cannot download another user's export because that would require
opening their database, which the admin privacy boundary forbids.

Deleting needs a fresh sign-in from the last 10 minutes. The detail page checks
`requireRecentAuth(admin.id)` server-side and hides the delete button behind the existing
`ReAuthDialog`; the service re-checks `requireRecentAuth` before deleting. The typed email is
compared case-insensitively with the target's full address. After `deleteUserAccount` succeeds,
`account_deleted` is queued with the old address and the audit row is written.

If a user had a cached open SQLite handle, deletion removes the row first so later lookups
fail; the privacy boundary prevents admin code from importing the user DB context to close it
explicitly (the existing delete path is used unchanged).

## Shared hooks (minimal, additive)

Two reads were extended so admin overrides actually apply to the user's agent:

1. `src/server/agent/auto-apply.ts` — `getAgentAutoApplySettings()` reads
   `user:<currentUserId>:agent_auto_apply_off` from the system database and forces `enabled:
false` while set. `shouldAutoApplyInApp()` uses that view, so the in-app agent asks before
   every change. The user's own setting is preserved and comes back when the override is
   cleared; `saveAgentAutoApplySettings` is unchanged.
2. `src/server/agent/model-settings.ts` — `getAgentModelSettings()` reads
   `user:<currentUserId>:agent_daily_cap` from the system database and uses
   `Math.min(adminCap, userCap)` as a ceiling (a higher admin value never raises a lower user
   cap, and a lower admin value caps a higher user cap). The effective value is what the user's
   Settings page shows, and `getAgentModelRuntime()` / the loop enforce it where the cap was
   already read. Clearing the key restores the user's own setting.

Key builders live in `src/server/admin/users/keys.ts`. No schema, migration, nav or shell files
were changed.

## Files added

- `src/server/admin/users/{keys,db-size,methods,queries,mutations,actions}.ts` + tests
- `src/components/admin/users/{format,confirm-action,user-access-controls,agent-controls,token-controls,delete-user-control,cancel-deletion-control,deletion-scheduled-chip}.tsx`
- `src/app/(admin)/admin/users/page.tsx`, `src/app/(admin)/admin/users/[id]/page.tsx`
- `e2e/47-admin-users.spec.ts`
- `docs/admin/USERS.md`, `docs/admin/screenshots/users/*.png`

## Tests

- Unit (all metadata-only; tests use temp system DBs):
  - `db-size.test.ts` — missing file, stat cache 60s, formatting.
  - `queries.test.ts` — 25/page cursor, search/filters/sorts, masked list output, detail sources,
    no token hash / no email variables, empty agent counters, user DB never created.
  - `mutations.test.ts` — each service: owner success, audit row, member/self refusal, last-owner
    protection, email queue, token revocation, overrides, delete with recent auth + typed email.
  - `actions.test.ts` — every action through the guard: owner ok, Zod validation, member refused,
    self-target refused, delete re-auth/typed email.
  - `hooks.test.ts` — admin auto-apply off and daily cap ceiling (both directions) on the existing agent read paths.
  - Existing `privacy.test.ts` still passes with the new admin files.
- E2E (`e2e/47-admin-users.spec.ts`, port 4811, workers 1; deletion cooling covered by
  `e2e/67-delete-cooling.spec.ts`):
  - list form filters, masked row, empty state, detail metadata and no user DB opened;
  - sign out everywhere kills an existing session, disable makes password sign-in fail and
    test-login return 403, disabled filter finds the user;
  - delete is gated behind re-auth (cleared cookie → `ReAuthDialog`), then typed email, redirects
    with a notice, removes the row/file, queues `account_deleted` and writes the audit row.

Commands run: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`,
`E2E_PORT=4811 npx playwright test e2e/47-admin-users.spec.ts --workers=1`.

## Screenshots

| View               | Light                                                                    | Dark                                                                   |
| ------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Users · 1280       | ![Users list 1280 light](screenshots/users/users-list-1280-light.png)    | ![Users list 1280 dark](screenshots/users/users-list-1280-dark.png)    |
| Users · 390        | ![Users list 390 light](screenshots/users/users-list-390-light.png)      | ![Users list 390 dark](screenshots/users/users-list-390-dark.png)      |
| User detail · 1280 | ![User detail 1280 light](screenshots/users/users-detail-1280-light.png) | ![User detail 1280 dark](screenshots/users/users-detail-1280-dark.png) |
| User detail · 390  | ![User detail 390 light](screenshots/users/users-detail-390-light.png)   | ![User detail 390 dark](screenshots/users/users-detail-390-dark.png)   |

All screenshots are under 150 KB (11–30 KB) and use flat UI tokens only.

## Remaining / notes

- Sign-in methods are inferred (see assumption above) because the schema has no provider column.
- Email delivery depends on the existing email provider; when email is not configured the resend
  actions return a plain error instead of silently pretending to send.
- Traffic-level presence and agent/activity system tables are filled by later phases; this view
  shows empty states when they are empty.
