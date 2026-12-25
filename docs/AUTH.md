# Authentication

Lifevels has three ways to sign in, all ending in the same kind of session:

1. **Google** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS` / `SIGNUP_MODE`).
2. **Email and password** — self-serve accounts with email confirmation and password reset.
3. **Owner password** (`APP_PASSWORD` or `APP_PASSWORD_HASH`) — a fallback that signs in as the
   owner and works even when email is off.

Sign-in logic lives in `src/lib/auth/`, `src/server/auth/`, `src/server/actions/auth-email.ts`,
`src/server/actions/account-auth.ts`, the pages under `src/app/(auth)/`, and the system tables in
`src/server/system/schema.ts`. Email is sent through the outbox in `docs/EMAIL.md`.

## Data model (system database)

The shared system DB (`SYSTEM_DATABASE_PATH`, default `<DATABASE_PATH without .db>.system.db`)
stores:

```
users
  email_verified_at    ms timestamp, null until confirmed (Google/owner count as verified)
  session_version      int, default 0; bumped to kill all of a user's sessions
  deletion_scheduled_at ms timestamp, null unless account deletion is scheduled
  ...existing id, email, name, image, db_path, role, status, created_at, last_login_at

user_credentials
  user_id primary key, password_hash (bcrypt cost 12), created_at, updated_at
  (a user with no password has no row)

auth_tokens
  id, user_id, type 'verify_email' | 'password_reset', token_hash (SHA-256),
  expires_at, used_at null, created_at
  (only the hash is stored; issuing a new token of a type invalidates older unused ones)

auth_attempts
  key primary key, count, window_start    (fixed-window rate limits)
```

The migration (`drizzle-system/0003_*.sql`) adds these columns/tables and backfills
`email_verified_at` for accounts that existed before email sign-up (Google and owner accounts).

## Flows

### 1. Sign up — `/signup`

1. `signupAction` applies the per-IP limit, then validates the email and password policy.
2. The shared sign-up policy (`resolveNewAccountPolicy` in `src/server/system/users.ts`) is the
   same one Google sign-in uses: `SIGNUP_MODE` (`allowlist` default / `open`), `ALLOWED_EMAILS`,
   `OWNER_EMAIL`, `MAX_USERS`. The owner email is never created by email sign-up (the owner
   signs in with Google or the owner password and sets a password in Settings).
3. Existing emails, refused emails and the owner email get the same neutral result
   (`If that address can sign up, we've sent a link.`) and no mail, after a dummy bcrypt compare
   so response time does not reveal which case occurred. A newly created member account gets a
   `users` row (no per-user database file is opened or created yet), a bcrypt credential, a
   24-hour `verify_email` token, and a `verify_email` queued mail.
4. The page shows **Check your email** with a **Resend link** button (rate limited 3/hour per
   email).

### 2. Confirm email — `/verify-email?token=`

1. `GET` only renders the confirm page; the token is not consumed, so mail scanners can prefetch.
   A small client component removes `token` from the address bar after load with
   `history.replaceState`.
2. Clicking **Confirm email** `POST`s to `verifyEmailAction`, which consumes the token atomically
   (`used_at`), sets `users.email_verified_at`, queues `welcome`, and redirects to
   `/login?verified=1`.
3. Expired, used, unknown and wrong-type tokens all show the same plain error and a link to
   request a new one. Requesting a new link invalidates the previous unused token.

### 3. Sign in — `/login`

1. The page shows Continue with Google, the email + password form, Forgot password / Create
   account links (hidden when email is not configured), and a collapsed **Owner password**
   section when `APP_PASSWORD` / `APP_PASSWORD_HASH` is set.
2. `loginEmailAction` applies 10 attempts / 15 min per email and 30 / 15 min per IP. Unknown
   accounts still run a dummy bcrypt cost-12 compare so timing doesn't reveal whether an email
   exists; every credential failure returns `Email or password is wrong.`
3. A correct password on an unverified account returns `Confirm your email first.` plus a
   **Resend link** button instead of creating a session.
4. On success the session cookie is a signed JWT with `sub = user id`, `email` and the user's
   `sv` (session version); redirects go through `safeNextPath`.

### 4. Forgot password — `/forgot-password`

1. `requestPasswordResetAction` applies 3/hour per email and 10/hour per IP and always returns
   the same confirmation.
2. A `password_reset` mail (60-minute, single-use token) is sent only when the address belongs to
   an active, verified user. Unknown, unverified and disabled addresses get no mail.

### 5. Reset password — `/reset-password?token=`

1. `GET` only renders the page (two password fields + show/hide toggles, token stripped from the
   URL after load). Passwords are never prefilled.
2. `resetPasswordAction` checks the token is valid before consuming it, validates the password
   policy against the user's email, then consumes the token, sets the credential (creating one
   for Google-only users), marks the email verified, invalidates every unused token for the
   user, bumps `session_version`, queues `password_changed`, and redirects to `/login?reset=1`.
3. Saving a new password signs all other sessions out; the next sign-in needs the new password.

### 6. Settings → Account (`/settings/account`)

- Shows the account email and whether it is verified.
- **Password**: with no credential yet, **Set password** (no current password, still sends
  `password_changed`); with a password, **Change password** requires the current one. Both bump
  `session_version`, re-issue only this device's session cookie, and queue `password_changed`.
- **Sign out everywhere** bumps `session_version` and re-issues this device's cookie, so every
  other device is signed out and this one stays signed in.

### 7. Google sign-in

- Google's verified address marks `email_verified_at` on first sign-in and sets user sign-in
  metadata. Existing accounts follow `upsertUserOnSignIn` rules (disabled accounts are refused;
  existing users can still sign in even if no longer on the allowlist).
- **Pre-hijack defence:** if someone signed up with a password and never confirmed the address,
  then the real mailbox owner signs in with Google, the account is marked verified, all pending
  tokens are invalidated, and the stored password credential is deleted. Passwords on already
  verified accounts are kept. The owner password sign-in (`ensureOwner`) applies the same cleanup
  whenever it verifies or adopts an unverified row, bumping the session version too.

### 8. Account deletion (24-hour cooling-off)

`deleteAccountAction` captures the account name and email, verifies the confirmation below, then
schedules deletion 24 hours ahead (`users.deletion_scheduled_at`), bumps `session_version` to
sign out every device, clears the session cookie, queues `account_deletion_scheduled` with the
exact deletion time and "Sign in before then to cancel", and redirects to
`/login?deletion=scheduled` with a clear notice.

- The dialog always asks the user to type their account email.
- Accounts with a password credential must also enter their current password. Wrong passwords
  are rate limited per user at 5 attempts per 15 minutes (`delete-account:user:<id>`).
- Accounts without a password credential (Google-only) cannot be re-authenticated with a
  password, so the dialog requires typing the word `DELETE` as well as the email.
- Signing in with a password, Google or the owner password while a deletion is scheduled and not
  yet due cancels it: the column is cleared, sign-in continues, and a one-time notice on the
  next page says `Deletion cancelled. Your account is untouched.` Disabled accounts stay
  disabled and a failed sign-in never cancels the schedule. Once the deadline has passed,
  signing in with a password, Google or the owner password is refused with
  `This account is scheduled for deletion and can no longer be recovered.` (logged as reason
  `deletion_due`) until the next `account-purge` run removes the account: no session is created
  and the deadline is not extended. A wrong password still gets the generic wrong-password
  reply before this check.
- Scheduling again while a deletion is already scheduled keeps the original deadline and session
  version, so a double submit cannot extend or shorten the cooling-off.
- A global job **account-purge** runs every 10 minutes and permanently removes accounts whose
  `deletion_scheduled_at` is in the past with the existing `deleteUserAccount` path (after
  closing the user's DB) and queues `account_deleted`. It is idempotent. The owner can schedule
  deletion only when no other accounts exist; the purge follows the same rule, so an owner is
  never purged while other accounts exist.

### 9. Admin re-authentication (recent auth)

Destructive admin actions call `requireRecentAuth(userId)`, which checks the signed 10-minute
httpOnly cookie `lifevels_admin_reauth` (`src/server/admin/recent-auth.ts`). Successful owner
sign-in (password, owner password or Google) sets it, and the shared `ReAuthDialog` confirms it
again when it is missing or expired.

- **Password:** `reauthAction` verifies the owner's stored credential, or `APP_PASSWORD` /
  `APP_PASSWORD_HASH` when no credential is stored, and records `admin.reauth` with
  `method: "password"`. Five wrong passwords per owner per 15 minutes are allowed.
- **Confirm with Google:** the dialog shows this button when Google sign-in is configured and
  links to `/api/auth/google?next=<current admin path>&reauth=1`. The password field stays when
  a stored credential or configured owner password exists; an owner with neither sees Google
  only.
- The Google start route treats `reauth=1` specially **only for a signed-in owner** (other
  callers get the ordinary sign-in flow; `reauth=1` has no effect for them). It reuses the
  existing state + PKCE cookie, restricts `next` through `safeAdminNextPath` (`safeNextPath`
  plus `/admin/**` only, after decoding) and uses `prompt=login` so Google asks the user to
  confirm again.
- The callback reuses the same state/CSRF and token checks, requires the Google email to be
  verified, and requires the returned account to be the **same owner**: matching current owner
  user id and email. A different Google account or a non-owner session is refused with a
  `reauth_mismatch` error on the admin page and no recent-auth cookie. Success records
  `admin.reauth` with `method: "google"` and redirects to the validated admin `next` path.

## Security rules

- Passwords are hashed with `bcryptjs` cost 12. Policy is NIST-style: 10 to 128 characters, not
  the email address or its local part, not in the built-in common-password list; no composition
  rules. Plain passwords are never logged, stored or returned.
- No account enumeration: sign-up, forgot-password and resend return the same message for
  existing and unknown addresses; login failure is always `Email or password is wrong.` unless a
  disabled account supplied the correct password, in which case the reply is `This account is
  disabled. Contact the person who runs this Lifevels.` (logged as reason `disabled`), or a
  scheduled-deletion account past its deadline supplied the correct password, in which case the
  reply is `This account is scheduled for deletion and can no longer be recovered.` (logged as
  reason `deletion_due`). A wrong password never reveals either state.
- Tokens are 32 random bytes (`crypto.randomBytes`, base64url). Only their SHA-256 hash is
  stored; comparisons use `timingSafeEqual`. Verify TTL is 24 h, reset TTL is 60 min; tokens are
  single use and at most one unused token of a type per user exists.
- Link scanners are safe: `/verify-email` and `/reset-password` only render on GET; the token is
  consumed by the POST server action triggered by a button. Tokens are removed from the address
  bar after load where possible.
- Rate limits (fixed window, system table `auth_attempts`):

  | Action | Limit |
  | --- | --- |
  | Login per email | 10 / 15 min |
  | Login per IP | 30 / 15 min |
  | Owner password (all IPs; wrong passwords count) | 20 / 15 min |
  | Admin re-auth per owner (wrong passwords count) | 5 / 15 min |
  | Delete account per user (password accounts, wrong passwords count) | 5 / 15 min |
  | Sign-up per IP | 5 / hour |
  | Forgot password per email | 3 / hour |
  | Forgot password per IP | 10 / hour |
  | Resend verification per email | 3 / hour |

  The owner-password global window counts wrong passwords across all IPs. Once 20
  wrong owner passwords land in 15 minutes, every owner-password attempt, including
  the correct password, is refused with `Too many tries. Try again in N minutes.`
  until the window passes, and the refusal is logged as a `rate_limited` login event.
  Anyone who can reach `/login` can therefore temporarily lock this fallback by
  guessing; Google sign-in and email-and-password sign-in are unaffected. Successful
  owner-password sign-ins do not use up the failure budget. Admin re-auth allows 5
  wrong passwords per owner per 15 minutes. Other limited requests reply
  `Too many tries. Wait a few minutes and try again.` Client IP is the
  first `x-forwarded-for` entry (set by Caddy), then `x-real-ip`, then `unknown`.
- Sessions carry `sv`. Middleware strips any client-supplied `x-lifevels-user` and
  `x-lifevels-sv` headers and forwards the verified values; `getUserDb()` rejects with
  `UnauthorizedError` when `sv` differs from `users.session_version`, which routes to the
  existing session-expired screen and clears the cookie.
- Auth pages and actions send `Cache-Control: no-store`. Forms use proper `autocomplete`
  (`email`, `current-password`, `new-password`, `name`); password fields are never prefilled and
  errors use `role="alert"` with `aria-describedby`.
- If email is not configured (`isEmailConfigured()` false), sign-up and forgot-password links are
  hidden, their pages (and verify/reset pages) say `Email isn't set up on this server.`, and
  Google plus the owner password keep working. Nothing crashes.
- A daily system job **auth-purge** (03:15) deletes used/expired tokens and auth attempts older
  than 24 hours.
- A global system job **account-purge** runs every 10 minutes and permanently deletes accounts
  whose 24-hour deletion cooling-off has elapsed.

## Environment

| Variable | Purpose |
| --- | --- |
| `SIGNUP_MODE` | `allowlist` (default) or `open`; applies to Google and email sign-up. |
| `ALLOWED_EMAILS` | Comma-separated addresses allowed in allowlist mode. |
| `OWNER_EMAIL` | Owner address (defaults to the first `ALLOWED_EMAILS` entry, else `owner@localhost`). The owner signs in with Google or the owner password, then can set a password in Settings; email sign-up never creates the owner row. |
| `MAX_USERS` | Optional cap on total accounts; refused new sign-ups get the neutral message. |
| `APP_PASSWORD` / `APP_PASSWORD_HASH` | Legacy owner fallback; shown as the collapsed **Owner password** section. Separate from account passwords. |
| `APP_URL` | Public base URL used in email links and redirects; falls back to the request origin. When it starts with `https://`, session, recent-auth and OAuth state cookies are marked `Secure`. |
| `SESSION_SECRET` | Signs session JWTs (at least 32 characters). |
| `COOKIE_SECURE` | Force `Secure` cookies (auto-detected behind HTTPS or an `https://` `APP_URL`). |
| `EMAIL_PROVIDER`, `MSG91_*` | Mail provider; see `docs/EMAIL.md`. |
| `DEV_MAIL_DIR` | Directory where the dev `log` provider writes JSON mail files (default `./data/dev-mail`). |

Because an `https://` `APP_URL` marks cookies `Secure`, testing that server over plain `http://` (for example `http://<VM-IP>` before TLS is set up) makes browsers drop the session cookie; unset `APP_URL` for a plain-HTTP test or open the site over HTTPS.

## Running locally

1. `npm install`, then `npm run setup` and fill `.env` (at minimum `SESSION_SECRET`; outside
   production the `log` mail provider is selected automatically when no MSG91 key is set).
2. Optional: set `DEV_MAIL_DIR=./data/dev-mail`, `SIGNUP_MODE=open` (or add your address to
   `ALLOWED_EMAILS`), and `APP_PASSWORD=...` for the owner fallback.
3. `npm run dev` and open `http://localhost:3000/signup`. Each message is written to
   `<DEV_MAIL_DIR>/<epoch>-<template>.json`; open the `verifyUrl` / `resetUrl` in the JSON (or
   read the `html` field) to follow the link.
4. In production set MSG91 variables; the log provider is disabled unless the e2e exception is
   explicitly enabled (`docs/EMAIL.md`). The e2e suite uses the log provider with
   `E2E_TEST_LOGIN_SECRET` + `E2E_ALLOW_TEST_LOGIN=1` and resets `data/e2e-dev-mail` before each
   run.

## Screenshots

Light theme, desktop 1280×900 and mobile 390×844, viewport captures.

| Page | Desktop | Mobile |
| --- | --- | --- |
| Login (email + password) | ![Login desktop](screenshots/login-desktop.png) | ![Login mobile](screenshots/login-mobile.png) |
| Login with Owner password open | ![Owner password open](screenshots/login-owner-password-desktop.png) | |
| Wrong password error | ![Wrong password](screenshots/login-wrong-password-desktop.png) | |
| Sign up | ![Sign up desktop](screenshots/signup-desktop.png) | ![Sign up mobile](screenshots/signup-mobile.png) |
| Sign up "Check your email" | ![Check your email desktop](screenshots/signup-check-email-desktop.png) | ![Check your email mobile](screenshots/signup-check-email-mobile.png) |
| Confirm email page | ![Confirm email desktop](screenshots/verify-email-desktop.png) | ![Confirm email mobile](screenshots/verify-email-mobile.png) |
| Forgot password | ![Forgot password desktop](screenshots/forgot-password-desktop.png) | ![Forgot password mobile](screenshots/forgot-password-mobile.png) |
| Reset password | ![Reset password desktop](screenshots/reset-password-desktop.png) | ![Reset password mobile](screenshots/reset-password-mobile.png) |
| Settings → Account password section | ![Account password desktop](screenshots/account-password-desktop.png) | ![Account password mobile](screenshots/account-password-mobile.png) |

The screenshots were captured against a demo database (`npm run db:seed-demo`, never
`data/planner.db`) with `EMAIL_PROVIDER=log`; the demo files were deleted afterwards.
