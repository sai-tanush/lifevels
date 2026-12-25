# Multi-user design

Lifevels turns from a one-person app into a product where each person signs in (Google, or an
email + password account) and sees only their own data.

## Storage: one SQLite file per user

```
data/
  planner.system.db          shared: accounts (users), nothing personal
  planner.db                 the owner's data (the existing single database, kept in place)
  planner-users/
    <userId>.db              every other user's data, same schema as today
  backups/
```

- **System database:** `SYSTEM_DATABASE_PATH`, defaulting to `<DATABASE_PATH without .db>.system.db`. It has its own Drizzle schema (`src/server/system/schema.ts`) and migrations folder (`drizzle-system/`, config `drizzle.system.config.ts`).
- **User databases:** `USERS_DIR`, defaulting to `<DATABASE_PATH without .db>-users/`. Files are named `<userId>.db` and use the existing schema and migrations (`drizzle/`). A user's file is created on first open, migrated, and seeded with defaults (`seedDefaultsOnFirstBoot`).
- **The owner keeps their data:** the owner (see below) gets `dbPath = DATABASE_PATH`, so the existing `data/planner.db` becomes the owner's database without being moved. That also keeps scripts, unit tests and the e2e suite (which write to `DATABASE_PATH` directly) working.
- **Why per-user files:** strong isolation (no `user_id` filter to forget), tiny changes to 12k lines of services, and export or delete is one file. SQLite comfortably handles thousands of small files on one VM.

### System schema

```
users
  id            text pk (uuid)
  email         text unique, lowercase
  name          text null
  image         text null           Google profile picture URL
  db_path       text not null       absolute or relative path to this user's SQLite file
  role          text 'owner' | 'member'
  status        text 'active' | 'disabled'
  email_verified_at  ms timestamp null (Google/owner accounts are verified)
  session_version    int default 0 (bumped to invalidate all sessions)
  created_at, last_login_at

user_credentials   user_id pk, password_hash (bcrypt cost 12), created_at, updated_at
auth_tokens        id, user_id, type 'verify_email' | 'password_reset',
                   token_hash (SHA-256), expires_at, used_at, created_at
auth_attempts      key pk, count, window_start (fixed-window auth rate limits)
email_outbox       transactional email queue (see docs/EMAIL.md)
```

## Who can sign in

| Env                               | Meaning                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| `SIGNUP_MODE=allowlist` (default) | Only `ALLOWED_EMAILS` can sign in (and get an account on first sign-in).            |
| `SIGNUP_MODE=open`                | Any verified Google account can sign up.                                            |
| `OWNER_EMAIL`                     | The owner. Defaults to the first address in `ALLOWED_EMAILS`. Owns `DATABASE_PATH`. |
| `MAX_USERS`                       | Optional cap on accounts; new sign-ups are refused once reached.                    |

- **Email + password sign-up** creates an unverified account, confirms the address by email, then
  signs in with the password. It follows the same `SIGNUP_MODE`, `ALLOWED_EMAILS`, `OWNER_EMAIL`
  and `MAX_USERS` rules; the owner email is never created by email sign-up (the owner uses Google
  or the owner password, then can set a password in Settings). Password reset and password
  change are email driven. See [AUTH.md](AUTH.md) for the full model, tables, flows and rate
  limits.
- **Owner password** (`APP_PASSWORD`) signs in as the owner. If `OWNER_EMAIL` is unknown, it uses `owner@localhost`. It is separate from an account password and appears in a collapsed
  "Owner password" section on `/login`.
- **Existing users** can always sign in, even if they're no longer on the allowlist, unless they're disabled.
- Since email sign-up, an unverified password account cannot sign in; if the same address later
  signs in with Google, Google's verified claim wins, the account is marked verified and the
  unverified password credential is removed (pre-hijack defence).

## Request flow

1. **Session:** the cookie is a JWT with `sub = user id`, `email`, and `sv` (the user's `session_version`, missing = 0). Sessions from the single-user app (`sub = "owner"`) are invalid, so the owner signs in once more.
2. **Middleware:**
   - It verifies the JWT, deletes any incoming `x-lifevels-user` and `x-lifevels-sv` headers, and sets both on the forwarded request from the verified session.
   - Unauthenticated requests redirect to `/login`. Public auth pages are `/login`, `/signup`, `/verify-email`, `/forgot-password`, `/reset-password`; `/api/auth/google*`, the session-expired route and the test-login route (when enabled) also pass. Signed-in users visiting an auth page go to `/dashboard`.
3. **`getDb()`** (`src/server/db/context.ts`) reads the headers via `headers()`:
   - It loads the user from the system database, cached briefly, rejects missing or disabled users, and rejects when the forwarded `sv` differs from `users.session_version` (`UnauthorizedError` -> existing session-expired redirect and cookie clear).
   - It opens that user's file from an LRU cache of open handles, capped at about 64.
4. **Outside a request** (no request scope), `getDb()` falls back to `DATABASE_PATH`. This is for scripts and unit tests. Jobs always use `forEachUserDb` / `runWithUserDb`.

## Code rules

- **Data access:** every server function that touches data starts with `const db = await getDb();`. Nothing imports `db` or `sqlite` from `@/server/db/client` except `context.ts` and CLI scripts.
- **Raw SQLite** (backup, export): use `(await getUserDb()).sqlite`.
- **Scheduled jobs** loop users with `forEachUserDb`, using each user's own timezone from their settings for "today".
- **Push, Calendar sync and reminders** are per user and also run inside `forEachUserDb`.
- **Backups** copy the system database plus every user database (`backups/<date>/system.db`, `backups/<date>/users/<id>.db`) and keep 30 days.

## Account management

Settings → Account shows:

- your name, email (with verified status) and picture;
- **Sign out** and **Sign out everywhere** (bumps `session_version`, keeping the current device);
- **Password**: set a password (Google-only accounts) or change it (current password required);
  both bump `session_version` and re-issue this device's cookie;
- **Download my data** (the existing export, now scoped to the user);
- **Delete my account**: type your email (and current password, or `DELETE` for Google-only accounts) to confirm. It schedules deletion 24 hours ahead, signs out every device, queues an `account_deletion_scheduled` email with the deadline, and lets the user cancel by signing in before then; sign-in after the deadline is refused until the account is purged. A global `account-purge` job (every 10 minutes) then deletes the user's database file, system row, credential and tokens, and queues an `account_deleted` email. The owner can't schedule their own deletion while other users exist.
- **Privacy**: a plain-language section explains what the owner of this Lifevels can see (that you signed in, when you were last active, which area of the app you used and how often, errors the app reported, assistant run counts/outcomes, and email delivery status) and what they never see (tasks, goals, notes, journal, money, chat text or API keys).

### Admin panel

The owner also gets `/admin`, a metadata-only super-admin area that reads only the system
database (presence, sign-in attempts, activity counts, redacted errors, assistant run logs,
system health and the audit log); every other user gets a plain 404. See
[admin/ADMIN.md](admin/ADMIN.md) for the index, access model, tables, retention, controls and
what is never collected.

## Testing

- **Unit:** resolution order, LRU cache, user creation and allowlist/open/max rules, owner adoption, and the per-user job loop.
- **E2E isolation:** two users create data, and neither sees the other's. Logging in as a second user uses a test-only route `POST /api/auth/test-login` (body `{ email, secret }`). It exists only when `E2E_TEST_LOGIN_SECRET` is set and refuses to work when `NODE_ENV=production` unless `E2E_ALLOW_TEST_LOGIN=1` is also set. The e2e config sets both; `checkEnv()` reports an error if they're set alongside a real `APP_URL`.
