# Admin — System health, email, security and controls

Phase 6 adds `/admin/system`: a metadata-only operational view for the owner
plus the system controls that need an audit trail. It never reads per-user
content tables or database rows; the admin privacy test scans every source in
`src/server/admin/**` and `src/app/(admin)/**` to enforce that boundary.

## Page sections

### Demo data

A **Demo data** section (marked "For testing only, remove before launch") loads or removes the
in-app sample set through `src/server/admin/demo/`. It shows the loaded status/counts and opens
typed-free confirm dialogs; loading explains "Adds 12 sample members and their activity. Real
accounts are never touched." Both actions require the owner guard, the 10-minute recent-auth
cookie, Zod validation and write `admin.demo.seed` / `admin.demo.remove` audit rows.

The set is deterministic and idempotent (re-seeding replaces previous demo rows), lives only in
the system database, and never creates or opens per-user database files or writes content tables.
Every demo row is tagged with a `demo-` user id or key/fingerprint prefix; fake users use
`@demo.lifevels.invalid` emails, have no credentials/Google identity and cannot sign in. They are
excluded from real-user limits (`MAX_USERS` and owner-delete counts), per-user job loops
(`listActiveUsers`/`forEachUserDb`/`openUserDb`), per-user backups and the email sender/retry
paths. Removal deletes only tagged rows, keeps real accounts/rows and audit history, and clears
the user lookup/DB-size caches.

While demo rows exist the admin shell shows a **Demo data is loaded** banner on every admin page.
When the system has no real users beyond the owner and no demo data, `/admin` shows a small hint
card with the same **Load demo data** button.

### Jobs

Every job registered through `src/server/jobs/registry.ts` (name, cron,
timezone, local target time, global vs per-user scope). Each row shows the
latest `job_runs_system` row (`last run`, `status`, redacted message) and the
error count in the last 7 days.

Running a job now requires the 10-minute recent-auth cookie before the job is
scheduled or audited.

`runRecordedJob` in `src/server/jobs/scheduler.ts` writes `job_runs_system`
additively alongside the existing per-user `job_runs` write:

- start: insert `running` with `jobName`, `userId` (null for global jobs) and
  `startedAt`;
- finish: update `status` to `success`, `skipped` (result starts with
  `skipped`) or `error`, `finishedAt` and `message_redacted`;
- messages pass `redactJobMessage`: emails are masked, JWTs/tokens and long
  digit runs redacted, whitespace collapsed, capped at 500 characters.

Global jobs (`!perUser`) have a **Run now** action. It calls `runJobNow`
through `runGlobalJobCore`, is rate-limited to 5 runs/minute per admin with
`auth_attempts` (`admin:job-run:<adminId>`), and writes a `system.job.run`
audit row. Per-user jobs cannot be triggered from this page.

### Backups

`getBackupOverview()` combines:

- last `nightly-backup` row from `job_runs_system` (time, status, message);
- newest dated backup folder from `listBackups(5)` (date, system/user/total
  sizes, user DB count);
- free/total disk space from `statfs` on the backup directory (or its nearest
  existing parent).

### Storage

File sizes via `stat` for the system database (`systemDatabasePath()`) and each
user's `dbPath`, each including its `-wal` journal and excluding `-shm` (still
never opening the database), with masked emails, a total and the top 10 largest
user databases. Sizes render in human B/KB/MB/GB/TB units. Missing files are
shown as `0 B` rather than failing the page.

### Email outbox

Counts of `email_outbox` rows by status (`pending`, `sending`, `sent`, `failed`,
`dead`), plus recent `failed`/`dead` rows with masked recipient, template,
attempt count, truncated error (160 characters) and a **Retry** button.
`variables_json` is never selected or returned to the page.

Retry (`retryOutboxRow`) only transitions `failed`/`dead` → `pending`, resets
`attempts` to 0, clears `last_error` and sets `next_attempt_at = now`; other
statuses return `not_retryable`. The server action requires the 10-minute recent-auth cookie, nudges
`processEmailOutbox()` and writes a `system.email.retry` audit row.

### Security

Computed from system metadata only:

- failed `login_events` by reason and masked IP prefix (`/24` IPv4, `/48`
  IPv6, or `unknown`) over 24 h and 7 d;
- rate-limit hits from `auth_attempts`: keys at or above their inferred window
  limit, with the subject masked (email or IP) and never the raw key;
- API token creations in 24 h / 7 d and the five newest rows with masked email,
  prefix, status (`active`/`revoked`/`expired`) — no hashes or names;
- new accounts per day for the last 7 days in Asia/Kolkata;
- spikes flagged in `detectSecuritySpikes`:
  - failed sign-ins: 25+ in the last hour, or 5+ and 3× the 7-day hourly average;
  - rate limits: 5+ keys at limit in the last hour or 25+ in 24 h;
  - API tokens: 10+ created in 24 h;
  - new accounts: 10+ today and 3× the prior 6-day average.

### Runtime

App version from `package.json`, Node version, process uptime, and a summary
of `checkEnv()` with counts plus sanitized messages. `sanitizeEnvIssueMessage`
removes URLs, email addresses, quoted values after `:` and long tokens so no
environment value reaches the page.

## System controls

### Maintenance banner

- Stored in `system_settings` under `maintenance_banner` as plain text.
- `sanitizeBannerText` drops script/style blocks, strips HTML tags and stray
  angle brackets, collapses whitespace/control characters and caps at 200
  characters.
- Rendered by `MaintenanceBanner` at the top of the `(lifeos)` layout for every
  signed-in user; React renders it as text (no HTML).
- Saving/clearing requires the 10-minute recent-auth cookie and is audited
  (`system.banner.set` / `system.banner.clear`) with only presence and length in the detail.

### Rate limits

- Scope: one IP address/prefix/CIDR, one email, or every key.
- IP matching supports exact IPv4/IPv6, partial prefixes and IPv4 CIDR plus
  basic IPv6 prefix matching. Matched keys cover login/signup/forgot IP
  counters (or login/forgot/resend email counters).
- Destructive: requires the 10-minute recent-auth cookie; the UI opens the
  shared `ReAuthDialog` when confirmation is missing.
- Audited as `system.rate_limit.clear` with scope, cleared count and masked
  target.

### Sign-up policy and allowlist

Stored in `system_settings` under `admin.signup_policy` as JSON with optional
fields:

```json
{ "mode": "allowlist", "maxUsers": 25, "allowedEmails": ["friend@example.com"] }
```

`getEffectiveSignupPolicy()` merges each field over the environment defaults
(`SIGNUP_MODE`, `MAX_USERS`, `ALLOWED_EMAILS`):

| field           | env default                          | override present                              |
| --------------- | ------------------------------------ | --------------------------------------------- |
| `mode`          | `resolveSignupMode(SIGNUP_MODE)`     | stored mode wins                              |
| `maxUsers`      | parsed `MAX_USERS` (or none)         | stored number wins; `null` removes an env cap |
| `allowedEmails` | `parseAllowedEmails(ALLOWED_EMAILS)` | stored list wins (including `[]`)             |

`resolveNewAccountPolicy()` in `src/server/system/users.ts` uses this effective
policy for Google sign-in and email sign-up. Until an admin saves something,
the environment stays the source of truth. Saving policy mode/`MAX_USERS`
writes those two override fields and leaves the allowlist on its previous
source; inviting or removing an email writes `allowedEmails` (merging env
entries the first time) and leaves mode/limit overrides intact. Resetting
deletes the setting row and returns to env defaults.

**Invite** adds a valid email to the DB-backed allowlist. Mode/limit save,
invite, remove and reset require recent auth and are audited
(`system.signup_policy.save`, `.invite`, `.remove`, `.reset`); audit details
contain counts and redacted emails only.

## Audit actions

| action                                      | target                      | destructive/recent-auth          |
| ------------------------------------------- | --------------------------- | -------------------------------- |
| `system.banner.set` / `system.banner.clear` | `system:maintenance_banner` | yes                              |
| `system.rate_limit.clear`                   | `auth_attempts:<scope>`     | yes                              |
| `system.email.retry`                        | `email_outbox:<id>`         | yes                              |
| `system.job.run`                            | `job:<name>`                | yes (also rate-limited 5/minute) |
| `system.signup_policy.save`                 | `signup_policy:policy`      | yes                              |
| `system.signup_policy.invite`               | `signup_policy:allowlist`   | yes                              |
| `system.signup_policy.remove`               | `signup_policy:allowlist`   | yes                              |
| `system.signup_policy.reset`                | `signup_policy:policy`      | yes                              |
| `admin.demo.seed`                           | `demo_data:demo_data`       | yes (recent auth; owner-only)    |
| `admin.demo.remove`                         | `demo_data:demo_data`       | yes (recent auth; owner-only)    |

All rows go through `recordAdminAudit` (append-only, email/token/amount
redaction, 2 KB detail cap).

## Tests

Unit tests in `src/server/admin/system/`:

- `job-runs.test.ts` — `job_runs_system` success/skipped/error writes,
  redaction, per-user `userId`, 7-day failure counts, job overview;
- `email.test.ts` — outbox counts, masked/truncated failures, no variables,
  retry transitions and refusals;
- `signup-policy.test.ts` — env fallback matrix, per-field overrides, `null`
  max users, invite/remove/reset, `resolveNewAccountPolicy` integration;
- `maintenance.test.ts` — banner sanitisation and storage/audit;
- `rate-limits.test.ts` — clearing by email, exact IP, prefix/CIDR, IPv6 and
  all; masked key descriptions;
- `security.test.ts` — aggregation, privacy of output, spike detection;
- `actions-core.test.ts` — audit rows for every action, job runner rate limit;
- `system-data.test.ts` — storage sizes/top 10, backup overview/disk, runtime
  and env-check redaction;
- `src/server/admin/demo/demo.test.ts` — demo counts/shape, idempotence, exact removal and cache
  clearing, real rows untouched, sign-in refusal, job/MAX_USERS/backup/outbox safety;
- `src/app/(admin)/admin/system/demo-actions.test.ts` — recent-auth gate, member refusal, Zod
  validation and `admin.demo.seed` / `admin.demo.remove` audit rows.

E2E `e2e/51-admin-system.spec.ts` covers sections rendering, banner sanitising
and showing to a member (who gets 404 on `/admin/system`), retrying a dead
email, and inviting an email that can then sign up. `e2e/55-admin-demo.spec.ts`
covers demo load/remove, populated admin views, the banner and Overview hint,
member 404 and axe on the Demo data section at 1280/390 light/dark. Recent-auth
requirements for banner, retry and run-job are covered by
`src/app/(admin)/admin/system/actions.test.ts`. Final light/dark 1280/390
screenshots live in `docs/admin/screenshots/final/`; demo-data screenshots live
in `docs/admin/screenshots/demo/` (see [ADMIN.md](ADMIN.md)).

## Screenshots

Light and dark, desktop (1280×900) and mobile (390×844), all under 150 KB:

- `docs/admin/screenshots/system/system-desktop-light.png`
- `docs/admin/screenshots/system/system-desktop-dark.png`
- `docs/admin/screenshots/system/system-mobile-light.png`
- `docs/admin/screenshots/system/system-mobile-dark.png`

Demo data (with the in-app demo set loaded, light/dark, 1280/390):

- `docs/admin/screenshots/demo/demo-section-{light,dark}-{1280,390}.webp`
- `docs/admin/screenshots/demo/overview-{light,dark}-{1280,390}.webp`
- `docs/admin/screenshots/demo/users-{light,dark}-{1280,390}.webp`
