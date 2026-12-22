# Multi-user design

Planvell turns from a one-person app into a product where each person signs in with Google
and sees only their own data.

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
  created_at, last_login_at
```

## Who can sign in

| Env | Meaning |
|---|---|
| `SIGNUP_MODE=allowlist` (default) | Only `ALLOWED_EMAILS` can sign in (and get an account on first sign-in). |
| `SIGNUP_MODE=open` | Any verified Google account can sign up. |
| `OWNER_EMAIL` | The owner. Defaults to the first address in `ALLOWED_EMAILS`. Owns `DATABASE_PATH`. |
| `MAX_USERS` | Optional cap on accounts; new sign-ups are refused once reached. |

- **Password sign-in** (`APP_PASSWORD`) signs in as the owner. If `OWNER_EMAIL` is unknown, it uses `owner@localhost`.
- **Existing users** can always sign in, even if they're no longer on the allowlist, unless they're disabled.

## Request flow

1. **Session:** the cookie is a JWT with `sub = user id` and `email`. Sessions from the single-user app (`sub = "owner"`) are invalid, so the owner signs in once more.
2. **Middleware:**
   - It verifies the JWT, deletes any incoming `x-planvell-user` header, and sets `x-planvell-user: <userId>` on the forwarded request.
   - Unauthenticated requests still redirect to `/login`. The only exceptions are `/login`, `/api/auth/google*`, and the test-login route when it's enabled.
3. **`getDb()`** (`src/server/db/context.ts`) reads the header via `headers()`:
   - It loads the user from the system database, cached briefly, and rejects missing or disabled users.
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
- your Google name, email and picture;
- **Sign out**;
- **Download my data** (the existing export, now scoped to the user);
- **Delete my account**: type your email to confirm. It deletes the user's database file and system row, then signs out. The owner can't delete themselves while other users exist.

## Testing

- **Unit:** resolution order, LRU cache, user creation and allowlist/open/max rules, owner adoption, and the per-user job loop.
- **E2E isolation:** two users create data, and neither sees the other's. Logging in as a second user uses a test-only route `POST /api/auth/test-login` (body `{ email, secret }`). It exists only when `E2E_TEST_LOGIN_SECRET` is set and refuses to work when `NODE_ENV=production` unless `E2E_ALLOW_TEST_LOGIN=1` is also set. The e2e config sets both; `checkEnv()` reports an error if they're set alongside a real `APP_URL`.
