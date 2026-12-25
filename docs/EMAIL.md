# Transactional email

Lifevels sends a small set of transactional emails: confirming an address, welcome, password
reset, password changed, account deleted and account deletion scheduled. Everything goes through a database outbox first, so
a slow or broken mail provider never blocks sign-up or password reset requests.

The provider is MSG91's transactional Email API in real deployments. Locally and in tests a
`log` provider writes each rendered message to a JSON file instead of sending it.

## How email flows work

```
auth flow (worker 2)                     system database (email_outbox)
  enqueueEmail({ to, template, vars }) ──▶ pending row (variables are single-use links)
        │                                      │
        │ setImmediate (best effort)           │ email-outbox job, every minute
        ▼                                      ▼
  processEmailOutbox() ◀──────────────────────┘
        │ claim due row atomically: pending -> sending (10 min lease)
        ▼
  render html + text (Handlebars templates in src/server/email/templates/)
        ▼
  provider: msg91 (POST /api/v5/email/send) or log (<DEV_MAIL_DIR>/<epoch>-<template>.json)
        ├─ success: status sent, provider_message_id saved, variables_json wiped to "{}"
        └─ failure: retryable -> pending with backoff; non-retryable or 5 attempts -> dead
```

- Templates are rendered in TypeScript for the dev log provider, tests and previews. MSG91
  renders its own dashboard template from the HTML in `email-templates/msg91/`; our variables
  (including `subject`) are passed into that Handlebars template.
- `enqueueEmail` validates the required variables for the template and throws a `TypeError` if
  one is missing or a link is not `http(s)://`. That is a programmer error, not a delivery
  failure.
- Per recipient and template, at most 5 messages are queued per hour. Extra requests are
  silently dropped (`queued: false`) and logged with a masked address only.
- The outbox is system-wide and lives in the system SQLite database (`email_outbox` table in
  `src/server/system/schema.ts`, migration `drizzle-system/0002_email_outbox.sql`). The job
  `email-outbox` runs every minute and is not per-user.

## MSG91 field mapping (verified)

Verified against the official MSG91 docs on 22 Dec 2026:
<https://docs.msg91.com/email/send-email-with-handlebars>

| Our field | MSG91 request field |
| --- | --- |
| endpoint | `POST {MSG91_API_BASE}/api/v5/email/send` (default base `https://control.msg91.com`) |
| auth | header `authkey: <MSG91_AUTH_KEY>`, `accept: application/json`, `content-type: application/json` |
| recipient | `recipients: [{ to: [{ name, email }], variables: { ...variables, subject } }]` |
| sender | `from: { name: MSG91_FROM_NAME, email: MSG91_FROM_EMAIL }`, `domain: MSG91_EMAIL_DOMAIN` |
| template | `template_id: <id from MSG91_TEMPLATE_<NAME>>` |
| reply-to | `reply_to: [{ email: MSG91_REPLY_TO }]` when `MSG91_REPLY_TO` is set |
| response id | `data.unique_id` from the JSON response |

The mapping lives in one pure function, `buildMsg91Payload` in
`src/server/email/providers/msg91.ts`, with a unit test. If MSG91 changes a field name it is a
one-line change there. The request times out after 10 seconds via `AbortSignal.timeout`.

## MSG91 setup checklist for the owner

1. Create a free MSG91 account at <https://control.msg91.com/signin/> and open **Email** from the
   dashboard.
2. Add your sending domain (for example `lifevels.example.com`) under Email → Domains and
   verify it. Use a subdomain like `mail.lifevels.example.com` if you prefer to keep the root
   domain's mail separate.
3. Add the DNS records MSG91 shows for that domain. In a typical setup these are:
   - **SPF**: a `TXT` record on your sending domain (or the host MSG91 gives you) that
     authorizes MSG91's sending servers, e.g. `v=spf1 include:msg91.com ~all` (use the exact
     value from the dashboard).
   - **DKIM**: one or more `TXT` (or `CNAME`) records with the selector MSG91 provides on your
     domain, carrying the public key from the dashboard.
   - **DMARC**: a `TXT` record on `_dmarc.lifevels.example.com`, e.g.
     `v=DMARC1; p=none; rua=mailto:you@lifevels.example.com` while you are testing, then
     `p=quarantine` once SPF and DKIM pass.
   - Add these records at your DNS provider and wait for MSG91's verification check to turn
     green. MX records are only needed for receiving mail; not for sending.
4. In MSG91, create one **transactional Handlebars template** for each file in
   `email-templates/msg91/`:
   - `verify_email.html` + `verify_email.subject.txt`
   - `welcome.html` + `welcome.subject.txt`
   - `password_reset.html` + `password_reset.subject.txt`
   - `password_changed.html` + `password_changed.subject.txt`
   - `account_deleted.html` + `account_deleted.subject.txt`
   - `account_deletion_scheduled.html` + `account_deletion_scheduled.subject.txt`

   Paste the HTML file into the template editor and the subject file into the subject field.
   Keep the `{{variable}}` names exactly as written (for example `{{name}}`, `{{verifyUrl}}`,
   `{{subject}}`). Do not add tracking pixels or extra links. If you edit a template in
   `src/server/email/templates/`, run `npm run email:export` and paste the new HTML.
5. Copy each MSG91 template id into the matching environment variable in `.env`:
   - `MSG91_TEMPLATE_VERIFY_EMAIL` — **mandatory** (email confirmation)
   - `MSG91_TEMPLATE_PASSWORD_RESET` — **mandatory** (password reset)
   - `MSG91_TEMPLATE_WELCOME` — optional (welcome email; a send fails as `dead` if unset)
   - `MSG91_TEMPLATE_PASSWORD_CHANGED` — optional (password-changed notice; a send fails as `dead` if unset)
   - `MSG91_TEMPLATE_ACCOUNT_DELETED` — optional (account-deleted confirmation; a send fails as `dead` if unset)
   - `MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED` — optional (account deletion scheduled notice; a send fails as `dead` if unset)
6. Set the sender and API settings in `.env`:
   - `MSG91_AUTH_KEY` — from MSG91 → Settings → API keys (use an email-scoped key if available).
   - `MSG91_EMAIL_DOMAIN` — the verified sending domain.
   - `MSG91_FROM_EMAIL` — an address on that domain, e.g. `no-reply@lifevels.example.com`.
   - `MSG91_FROM_NAME` — defaults to `Lifevels`.
   - `MSG91_REPLY_TO` — optional reply address.
7. Restart the app and check `[env]` lines at boot. A complete setup prints no MSG91 warning.
8. Send a real test:
   ```bash
   npm run email:test -- you@example.com verify_email
   ```
   Then try `welcome`, `password_reset`, `password_changed`, `account_deleted` and
   `account_deletion_scheduled` if you want to check every template's rendering in your mail
   client.

## Template variables

`src/server/email/templates/meta.ts` is the single source of truth for subjects, preheaders,
required variables and URL variables. `enqueueEmail` and the renderer both validate against it.
Every variable is HTML-escaped in the HTML version, and any URL variable must start with
`http://` (local development only) or `https://`.

### `verify_email`

- Subject: `Confirm your email for Lifevels`
- Variables: `name`, `verifyUrl` (http/https), `expiresInHours`, `appUrl` (http/https)

### `welcome`

- Subject: `You're in. Welcome to Lifevels`
- Variables: `name`, `appUrl` (http/https)

### `password_reset`

- Subject: `Reset your Lifevels password`
- Variables: `name`, `resetUrl` (http/https), `expiresInMinutes`, `appUrl` (http/https)

### `password_changed`

- Subject: `Your Lifevels password was changed`
- Variables: `name`, `changedAt`, `appUrl` (http/https)

### `account_deleted`

- Subject: `Your Lifevels account was deleted`
- Variables: `name`, `deletedAt`

### `account_deletion_scheduled`

- Subject: `Your Lifevels account is scheduled for deletion`
- Variables: `name`, `deletionAt`, `loginUrl` (link to `/login` to cancel)

Each template also receives `subject` in the variables sent to MSG91 (MSG91 templates own the
subject in the dashboard). Every template has an HTML and a plain-text version with the same
links, and a shared footer explaining why the message was sent.

## Environment reference

| Variable | Purpose |
| --- | --- |
| `EMAIL_PROVIDER` | `msg91` or `log`. Default: `msg91` when `MSG91_AUTH_KEY` is set, else `log` outside production, else off. |
| `MSG91_AUTH_KEY` | MSG91 API auth key (secret; never printed). |
| `MSG91_EMAIL_DOMAIN` | Verified sending domain, e.g. `lifevels.example.com`. |
| `MSG91_FROM_EMAIL` | From address on that domain. |
| `MSG91_FROM_NAME` | From display name; default `Lifevels`. |
| `MSG91_REPLY_TO` | Optional Reply-To address. |
| `MSG91_API_BASE` | Optional API base override for tests (default `https://control.msg91.com`). |
| `MSG91_TEMPLATE_VERIFY_EMAIL` | **Required.** MSG91 template id for `verify_email`. |
| `MSG91_TEMPLATE_PASSWORD_RESET` | **Required.** MSG91 template id for `password_reset`. |
| `MSG91_TEMPLATE_WELCOME` | Optional. MSG91 template id for `welcome`; if unset, a `welcome` send fails non-retryably (`dead`). |
| `MSG91_TEMPLATE_PASSWORD_CHANGED` | Optional. MSG91 template id for `password_changed`; if unset, a `password_changed` send fails non-retryably (`dead`). |
| `MSG91_TEMPLATE_ACCOUNT_DELETED` | Optional. MSG91 template id for `account_deleted`; if unset, an `account_deleted` send fails non-retryably (`dead`). |
| `MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED` | Optional. MSG91 template id for `account_deletion_scheduled`; if unset, that send fails non-retryably (`dead`). |
| `DEV_MAIL_DIR` | Output directory for the dev `log` provider; default `./data/dev-mail`. |

`checkEnv()` warns when MSG91 is partially configured, naming the missing required keys (never
values): `MSG91_AUTH_KEY`, `MSG91_EMAIL_DOMAIN`, `MSG91_FROM_EMAIL`,
`MSG91_TEMPLATE_VERIFY_EMAIL` and `MSG91_TEMPLATE_PASSWORD_RESET` are required for email to be
on. The four optional template ids (`WELCOME`, `PASSWORD_CHANGED`, `ACCOUNT_DELETED`,
`ACCOUNT_DELETION_SCHEDULED`) are not
required to turn email on; when they are missing, `checkEnv()` prints a warning naming them, and
a send for that template throws a non-retryable error so the outbox row becomes `dead`.
In production with no working provider it prints an info line:
`Email is off: sign-up and password reset are disabled`. The `log` provider is never active in
production, except when the e2e suite sets the same flags as the test-login route
(`E2E_TEST_LOGIN_SECRET` plus `E2E_ALLOW_TEST_LOGIN=1`).

## Reading dev mail locally

With no MSG91 settings and `NODE_ENV` not `production`, the `log` provider is selected
automatically. Each mail is written to:

```
<DEV_MAIL_DIR>/<epoch>-<template>.json
```

The JSON contains `to`, `template`, `subject`, `variables`, `html` and `text`. The console
prints one line with the template, a masked recipient (`j***@example.com`) and the file name.
Open the JSON's `html` field or drop it in a browser to inspect the message. `npm run
email:preview` writes browser previews and PNGs to `docs/email-previews/` without sending
anything.

## Outbox states

| Status | Meaning |
| --- | --- |
| `pending` | Waiting to be claimed; `next_attempt_at` is the earliest time it may send. |
| `sending` | Claimed by a worker. `next_attempt_at` holds a 10-minute lease; a row still in `sending` when the lease expires is returned to `pending`. |
| `sent` | Delivered to the provider; `sent_at` and `provider_message_id` are set and `variables_json` is wiped to `{}`. |
| `failed` | Reserved state in the schema; current retries go back to `pending` with a backoff. |
| `dead` | Gave up: a non-retryable provider error (e.g. bad template id, HTTP 4xx other than 429) or 5 failed attempts. Variables are wiped, `last_error` keeps a short reason. `dead` rows are kept until the 14-day purge and never retried automatically. |

Retryable failures (HTTP 429, HTTP 5xx, network errors, the 10-second timeout) go back to
`pending` with backoff: 1 minute, 5 minutes, 30 minutes, 2 hours (capped at 5 total attempts).
`last_error` is truncated to 300 characters and never stores response bodies.

## Privacy notes

- The outbox stores the recipient address, template name, optional user id and the template
  variables (including single-use links/tokens) until the message is sent or marked `dead`.
- On success (and when a row becomes `dead`) `variables_json` is set to `{}` so tokens do not
  remain in the database.
- Any outbox row older than 14 days is deleted by the next outbox run, sent or not.
- Logs never contain variables, tokens or full recipient addresses; addresses are masked like
  `j***@example.com`.
- No open tracking, click tracking, pixels or marketing links are included in any email.
- Emails that are rendered to disk by the dev `log` provider are local development artifacts;
  treat `data/dev-mail/` like `.env` and do not commit it.

## Troubleshooting

- **HTTP 401 / invalid authkey**: check `MSG91_AUTH_KEY` in `.env` and that the key belongs to
  the same MSG91 account as the sending domain. Keys have no spaces; restart after editing.
- **Domain not verified / sender rejected**: make sure `MSG91_EMAIL_DOMAIN` is the exact
  verified domain in MSG91 and `MSG91_FROM_EMAIL` uses that domain. Re-check SPF, DKIM and DMARC
  records in DNS; verification can take a while after adding them.
- **Template id wrong**: the error is non-retryable and the row goes to `dead` with a message
  naming the missing env var. Check each `MSG91_TEMPLATE_*` value matches the id in the MSG91
  dashboard for that template. Run `npm run email:test -- you@example.com <template>` to test
  one template without the outbox.
- **Variables not rendering**: compare the `{{variable}}` names in `email-templates/msg91/*.html`
  with the variable table above. MSG91 templates must use double braces and the exact names.
  `npm run email:export` regenerates the files from the source templates; paste the updated HTML
  into MSG91.
- **Mail in spam**: finish domain verification, wait for DKIM and DMARC to pass, use a real
  subdomain and from address instead of a free mailbox, and keep the template close to the
  plain transactional copy in this repo. Check MSG91's delivery logs for bounces or complaints.
- **Email is off in production**: `checkEnv()` prints the info line when no provider is
  configured. Set `MSG91_AUTH_KEY`, `MSG91_EMAIL_DOMAIN`, `MSG91_FROM_EMAIL` and the two
  mandatory ids (`MSG91_TEMPLATE_VERIFY_EMAIL`, `MSG91_TEMPLATE_PASSWORD_RESET`); add the
  optional `MSG91_TEMPLATE_WELCOME`, `MSG91_TEMPLATE_PASSWORD_CHANGED`,
  `MSG91_TEMPLATE_ACCOUNT_DELETED` and `MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED` ids for those
  emails. (Or temporarily set
  `EMAIL_PROVIDER=log` only in local development.)
