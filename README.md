# Lifevels

Personal, single-user life planner: Notion-style pages for goals, days, habits, body,
learning and money (₹), plus a gamified "Hunter System" for the gym. Built for 2027.

Read `PLAN.md` for architecture and data model, `EPICS.md` for the delivery checklist and
`DESIGN.md` for the mandatory UI rules.

## Stack

- Next.js 15 (App Router, TypeScript, Server Components + Server Actions)
- Tailwind CSS v4 + shadcn/ui primitives, lucide icons, next-themes (light/dark)
- SQLite via Drizzle ORM + better-sqlite3 (WAL mode, migrations on boot)
- Single-user auth: password in env, bcrypt, signed `jose` JWT in an httpOnly cookie
- Docker Compose: Next standalone container + Caddy reverse proxy

## Documentation

- [Design](DESIGN.md) — visual tokens and UI rules
- [Authentication](docs/AUTH.md) — sign-in, sessions, email verification, password reset and rate limits
- [Multi-user storage](docs/MULTI_USER.md) — per-user databases, account lifecycle and the Settings privacy note
- [Email](docs/EMAIL.md) — transactional outbox and providers
- [Agent API](docs/AGENT.md) — assistant tools, scopes, flows, privacy and curl examples
- **Admin** — [docs/admin/ADMIN.md](docs/admin/ADMIN.md) is the index for the metadata-only super-admin panel, with [Users](docs/admin/USERS.md), [Activity](docs/admin/ACTIVITY.md), [Errors](docs/admin/ERRORS.md), [Agent logs](docs/admin/agent.md) and [System](docs/admin/system.md)

## Local development

Requires Node 20+ (developed on Node 24) and npm. `pnpm` is not used.

```bash
npm install
npm run setup               # creates .env with generated secrets; then fill in the rest
npm run db:migrate          # applies ./drizzle migrations to ./data/planner.db
npm run db:seed             # idempotent: areas, finance categories, exercises, trackers, quest template
npm run dev                 # http://localhost:4120
```

Open `http://localhost:4120` → redirected to `/login` → **Continue with Google** (or your
password) → `/dashboard`. At startup the server prints `[env]` lines saying what is enabled
and what is missing in `.env`.
Migrations and first-boot default seeding also run automatically at server start
(`src/instrumentation.ts`).

### Scripts

| Script                        | What it does                                                         |
| ----------------------------- | -------------------------------------------------------------------- |
| `npm run dev`                 | Next dev server                                                      |
| `npm run build` / `npm start` | Production build / serve                                             |
| `npm run lint`                | ESLint (next/core-web-vitals + TypeScript)                           |
| `npm run setup`               | Create or update `.env`; generates `SESSION_SECRET` and VAPID keys   |
| `npm run format`              | Prettier                                                             |
| `npm run db:generate`         | Generate a migration from `src/server/db/schema.ts` into `./drizzle` |
| `npm run db:migrate`          | Apply pending migrations (`scripts/migrate.ts`)                      |
| `npm run db:seed`             | Idempotent seed (`scripts/seed.ts`)                                  |
| `npm run db:studio`           | Drizzle Studio                                                       |
| `npm run icons`               | Regenerate PWA PNG icons from `scripts/generate-icons.mjs` (sharp)   |
| `npm run ui:audit`            | UI audit: screenshots, DOM checks, axe and contact sheets            |
| `npm run ui:gallery`          | Rebuild `docs/reports/screenshots/` and `SCREENSHOTS.md` from audits |
| `scripts/backup.sh`           | Host-side SQLite backup into `data/backups/`, keeps 30               |

### Environment

All configuration lives in `.env`; `.env.example` documents every setting. You only ever edit
that file. `npm run setup` fills the secrets, and the app validates the rest at startup
(`src/lib/env.ts`).

| Variable                      | Purpose                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| `APP_URL`                     | Public address, e.g. `https://lifevels.example.com` (production; used for Google redirects) |
| `GOOGLE_CLIENT_ID`            | Google OAuth client ID, used for sign-in and Calendar                                       |
| `GOOGLE_CLIENT_SECRET`        | Google OAuth client secret                                                                  |
| `ALLOWED_EMAILS`              | Comma-separated Google accounts allowed to sign in; empty means nobody                      |
| `APP_PASSWORD`                | Optional password sign-in; hashed in memory with bcrypt at boot                             |
| `APP_PASSWORD_HASH`           | Optional pre-hashed bcrypt password (takes precedence)                                      |
| `SESSION_SECRET`              | Signs sessions and encrypts Google tokens (generated by `npm run setup`)                    |
| `VAPID_PUBLIC_KEY`            | Web Push public key (generated; leave empty to disable push)                                |
| `VAPID_PRIVATE_KEY`           | Web Push private key (generated)                                                            |
| `VAPID_SUBJECT`               | Push contact, e.g. `mailto:you@example.com`                                                 |
| `DATABASE_PATH`               | SQLite file path, default `./data/planner.db`                                               |
| `BACKUP_DIR`                  | Optional backup directory, default `<DATABASE_PATH dir>/backups`                            |
| `COOKIE_SECURE`               | Optional `true` to force `Secure` cookies (auto-set behind HTTPS or an https `APP_URL`)      |
| `GOOGLE_REDIRECT_URI`         | Optional Calendar redirect override; default `<APP_URL>/api/integrations/google/callback`   |
| `AMFI_NAV_URL`                | Optional override for AMFI's public NAV file used by the daily CAS NAV refresh job          |
| `STRAVA_CLIENT_ID`            | Optional Strava API app client ID (see Strava integration)                                  |
| `STRAVA_CLIENT_SECRET`        | Optional Strava API app client secret                                                       |
| `STRAVA_WEBHOOK_VERIFY_TOKEN` | Optional verify token for the Strava webhook subscription                                   |
| `STRAVA_API_BASE`             | Optional Strava API base override (default `https://www.strava.com/api/v3`)                 |
| `STRAVA_OAUTH_BASE`           | Optional Strava OAuth base override (default `https://www.strava.com`)                      |

### Email

Transactional email (address confirmation, welcome and password reset) uses the MSG91 API with a local dev `log` provider; see [docs/EMAIL.md](docs/EMAIL.md) for setup, templates and troubleshooting.

### Agent API

- **Agent access** (Settings → Agent access): scoped, revocable bearer tokens for `/api/v1` plus the in-app Ask Lifevels assistant. An agent can read and propose tasks, habits, journal entries, expenses and workouts; opt-in auto-apply can run only simple non-money tools (with an inline Done/Undo and a daily cap), money tools always ask, an optional evening check-in sends one push when habits/journal/workout/tasks are still open, and clean bank alerts become suggested entries to confirm or reject. See [docs/AGENT.md](docs/AGENT.md) for tools, scopes, flows, check-in, privacy, security rules and curl examples. Set `AGENT_ENABLED=false` to turn it off.
- **Voice input** (Settings → Agent → Voice): free on-device speech-to-text using open-source Whisper via Transformers.js in a Web Worker (WebGPU when available, WASM fallback), with a one-time model download, English/Hindi/Hinglish, an optional English-only Moonshine model, and the browser speech service kept as an option. Audio never leaves the device on the on-device engine; see [docs/AGENT.md](docs/AGENT.md), [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) and [docs/agent/VOICE_REPORT.md](docs/agent/VOICE_REPORT.md).

## First-run setup wizard

### How to set up

No environment variables or external keys are needed. New accounts are sent to `/welcome`
right after their first sign-in; existing planners (including the owner) are never redirected.
The wizard is skippable and saves each step to the user's settings table (`onboarding.status`,
`onboarding.step`, `hunter.enabled`, `onboarding.sample_data`).

- **Skip setup** ends the wizard and keeps the setup checklist on the dashboard.
- **Explore with sample data first** (step 1, empty planners only) loads a small invented
  dataset; the dashboard then shows a banner with **Start fresh**, which asks for confirmation
  and resets the planner in one transaction.
- **Hunter System** is on by default. Turning it off in the wizard or in
  **Settings → Preferences** hides Gym from the sidebar, mobile navigation, command palette and
  dashboard.
- The wizard uses the existing areas, goals, trackers, accounts, budgets and Hunter services;
  re-running it updates by name instead of creating duplicates.

## Sign in with Google

Sign-in asks Google only for your name and email (`openid email profile`), so the app needs
no Google review. Only addresses in `ALLOWED_EMAILS` can get in; everyone else sees "That Google
account doesn't have access". Password sign-in stays available if `APP_PASSWORD` is set.

1. [Google Cloud Console](https://console.cloud.google.com/) → create a project (e.g. "Lifevels").
2. **Google Auth Platform → Branding**: app name "Lifevels", support email, logo, and once you
   have a domain, the home page, privacy policy and terms links plus the authorized domain.
3. **Audience**: External. While in _Testing_, add your Gmail as a test user (testing allows at
   most 100 users and asks them to sign in again after 7 days). Click **Publish app** for real use.
4. **Clients → Create client → Web application**, with Authorized redirect URIs:
   - `https://<your-domain>/api/auth/google/callback` (sign-in)
   - `https://<your-domain>/api/integrations/google/callback` (Calendar, optional)
   - `http://localhost:4120/api/auth/google/callback` (local development)
5. Copy the client ID and secret into `.env` with `ALLOWED_EMAILS=<your Gmail>` and
   `APP_URL=https://<your-domain>`, then restart. Google won't accept a raw IP address as a
   production redirect, so sign-in on the VM needs the domain and HTTPS (see the Caddyfile).

Use a separate client for development and production if you like; only `.env` changes.

### Email and password

Lifevels also supports email + password accounts: sign up at `/signup` (following the same
`SIGNUP_MODE` / `ALLOWED_EMAILS` / `MAX_USERS` rules), confirm the address from the email, then
sign in. Forgot password, verification resend and Settings → Account password changes are all
included. Transactional mail goes through the outbox (`docs/EMAIL.md`); if email is not
configured, sign-up and forgot-password links are hidden and Google / owner password keep
working. See [docs/AUTH.md](docs/AUTH.md) for flows, tables, sessions and rate limits.

## Admin panel

The owner account (`role = 'owner'`) has a metadata-only super-admin area at `/admin`:
overview analytics, online presence, users and user detail, activity feed, grouped errors,
agent run logs and kill switch, system health/controls, and the append-only audit log. Every
other account and signed-out visitor gets a login redirect or a plain 404.

### Admin

See [docs/admin/ADMIN.md](docs/admin/ADMIN.md) for the admin index, access model, system
tables, retention, recent-auth controls, kill switch, maintenance banner, locked-out recovery
and what is never collected. Details: [Users](docs/admin/USERS.md),
[Activity](docs/admin/ACTIVITY.md), [Errors](docs/admin/ERRORS.md),
[Agent logs](docs/admin/agent.md), [System](docs/admin/system.md). The Settings → Account
page also includes a short privacy note explaining this metadata boundary to every user.

## Docker

```bash
npm run setup               # or: node scripts/setup-env.mjs; then fill in Google or APP_PASSWORD
docker compose up -d --build
```

- `app` builds the Next standalone bundle (`node:22-alpine`, compiles `better-sqlite3` with
  python3/make/g++), exposes `:3000` internally and stores SQLite in `./data` mounted at
  `/app/data`. Migrations run on startup.
- `caddy` serves `:80` as a reverse proxy to `app:3000`. For HTTPS later, replace `:80` in
  `Caddyfile` with your domain; Caddy handles certificates automatically.
- On first boot the app creates the SQLite database, runs migrations and seeds the default
  areas, categories, exercises, trackers, quest template and settings once (guarded by the
  `system.seeded_at` setting, so restarts and later edits are never overwritten). The host
  seed script remains available for manual runs against the same `./data` volume:
  `npm run db:seed`.

Backups, exports, notifications, Google Calendar and VM deployment are covered in the sections
below.

## PWA & mobile install

The app ships `app/manifest.ts` (standalone, monogram "27" icons + maskable), light/dark
`theme-color` meta, iOS web-app meta tags, `public/sw.js` and `public/offline.html`.

- **Android Chrome:** open the site → menu → **Install app** / **Add to Home screen**.
- **iOS Safari:** Share → **Add to Home Screen** → open from the Home Screen icon.
- The service worker is registered in production. It precaches the offline page and icons,
  serves static assets cache-first, uses network-first for page navigations (falling back to
  the last cached page or `/offline.html`), and handles push notifications.

Icons live in `public/icons/`. Regenerate them with `npm run icons` (edit
`scripts/generate-icons.mjs`).

## Backups & data export

- **Scheduler:** `src/server/jobs/scheduler.ts` starts from `instrumentation.ts` (node runtime
  only, guarded against double start in dev). Jobs run with `node-cron` in `Asia/Kolkata`:
  `nightly-backup` 02:30, `daily-rollover` 00:05 (`onDailyRollover` hooks), `quest-resolve`
  23:59 (`onDayEnd` hooks), `calendar-sync` every 15 minutes, `reminders` every minute. Every
  run is recorded in `job_runs`.
- **In-app backups:** nightly `db.backup()` into `data/backups/planner-YYYY-MM-DD.db`, keeping
  the newest 30. **Settings → Data & backups** can run one immediately, list recent backups,
  download any copy, and shows recent job runs.
- **Exports:** Settings → Data → JSON (all tables) or CSV zip (one file per table), plus
  `/api/export/json` and `/api/export/csv`.
- **Host-side cron:** add to `crontab -e` on the VM (uses `sqlite3 .backup`, or falls back to
  the running app container):

  ```cron
  30 2 * * * /opt/lifevels/scripts/backup.sh >> /var/log/lifevels-backup.log 2>&1
  ```

- **Off-VM copy (optional):** `rsync -av --delete /opt/lifevels/data/backups/ backup-host:/srv/lifevels-backups/`
  from the same cron or a second line, e.g. `15 3 * * *`.

To restore locally: stop the app, replace `data/planner.db` with a backup (remove stale
`planner.db-wal`/`-shm`), then start the app again.

## Notifications (Web Push)

Settings → **Notifications** registers this browser for push and lets you enable/disable
reminders with times: morning daily quest (07:00), habits (20:00), evening journal (21:30),
screen time (21:30, off by default), and budget alerts (fired by hooks). On iPhone, add the
PWA to the Home Screen first (iOS 16.4+).

Generate VAPID keys once and add them to `.env`:

```bash
npx web-push generate-vapid-keys
# copy Public Key -> VAPID_PUBLIC_KEY, Private Key -> VAPID_PRIVATE_KEY
# optional: VAPID_SUBJECT=mailto:you@example.com
```

Without keys the settings page explains what is missing and push sends are skipped gracefully.
Subscriptions are stored in `push_subscriptions`; the push helper is
`sendPush(title, body, url)` in `src/server/integrations/push.ts`.

## Google Calendar integration

Syncs the next 30 days of selected calendars into `calendar_events_cache` every 15 minutes and
on demand. Enable it in **Settings → Integrations**: Connect, pick calendars, Sync now,
Disconnect. Tokens are encrypted at rest with AES-256-GCM using a key derived from
`SESSION_SECRET`.

1. In the [Google Cloud Console](https://console.cloud.google.com/), create (or pick) a project.
2. Enable **Google Calendar API** (APIs & Services → Library).
3. Configure the **OAuth consent screen**: External, add your own Google account as a test user.
4. Create credentials → **OAuth client ID** → **Web application**. Add authorized redirect URIs
   matching where you run the app:
   - `https://<your-domain>/api/integrations/google/callback`
   - `http://localhost:4120/api/integrations/google/callback` (local dev)
5. Put the client id and secret in `.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   optionally `GOOGLE_REDIRECT_URI` to pin one redirect URI), restart the app, then open
   Settings → Integrations. The exact redirect URI is shown on that page.

Helpers for other modules (`src/components/platform/calendar.ts`):

- `getEventsForDate(date)` — cached events overlapping an IST date.
- `<CalendarEventsList date={today} />` — server component ready to mount on the daily page
  or dashboard.
- `createCalendarEvent({ title, start, end })` — push a planned gym/study block to the first
  selected calendar.

## Screen-time tracker

Phase 1 manual screen-time tracking for **YouTube**, **Instagram** and **Shorts & Reels**, built
on the Hobbies trackers. No API keys or environment variables are needed.

### How to set up

1. Open **Hobbies** and click **Add screen-time trackers**. This adds YouTube (60 min/day),
   Instagram (45 min/day) and Shorts & Reels (30/day) in the Health area as daily limits.
   Rename, retarget or remove them like any other tracker.
2. Log today's numbers with **Log today's screen time** on Hobbies, the ⌘K command palette
   ("Log screen time"), or the push reminder. Copy the totals from Digital Wellbeing (Android)
   or Screen Time (iPhone); the date can be changed to backfill another day.
3. Optional nightly reminder: **Settings → Notifications → Screen time**, default 21:30 local
   time and off until you enable it.
4. At day end, staying within every logged screen-time limit earns 15 XP
   (`focus.day_under_limit`); going over only skips the XP. See the **Screen time** card in
   Analytics → Habits & hobbies for daily/weekly totals against limits, and the weekly review
   line for days within limit.

## Mutual fund CAS import

Import holdings and transactions from a CAMS or KFintech Consolidated Account Statement (CAS) PDF in
**Finance → Import → Mutual fund statement**. The PDF is read in memory with `pdfjs-dist` and never
written to disk; the password is used once in memory and never stored.

### How to set up

1. Request a CAS from CAMS, KFintech or MF Central and choose a password when requesting it. The
   password-protected PDF arrives by email.
2. Open **Finance → Import → Mutual fund statement**, upload the PDF, enter the password and choose
   **Read statement**.
3. Check the preview (new and matched schemes, transactions to add, skipped duplicates and odd
   lines) and confirm. Re-importing a newer CAS only adds new transactions and updates the
   statement-date valuation (units × NAV).

Purchases, SIPs and switch-ins become transfers into the holding; redemptions and switch-outs become
transfers out. Holdings are matched by AMFI code or scheme name, and new ones are created with type
`mutual_fund` and the AMC as platform. Deduplication uses `fin_transfers.import_key` (folio + date

- amount + units), and `inv_holdings.amfi_code` stores the AMFI scheme code.

The optional daily AMFI NAV refresh is off by default; turn it on with the switch on the import
page. The per-user `mf-nav-refresh` job downloads AMFI's public NAV file (`AMFI_NAV_URL`, default
`https://www.amfiindia.com/spages/NAVAll.txt`) and values holdings with an AMFI code using the units
saved from their statements × the latest NAV.

## Bank statement PDF import

Import bank spending, income and UPI payments from a bank statement PDF in **Finance → Import →
Bank statement PDF**. Statements are parsed in memory with `pdfjs-dist` and never written to
disk; a PDF password is used once in memory and never stored. There are no new environment
variables for this feature.

Parsers cover HDFC, SBI, ICICI, Axis and Kotak savings/current statements, with a generic
date / narration / debit / credit / balance table parser as fallback. Bank and account ending
are detected from the header, and the running balance is used to verify each row (mismatched
rows are flagged). CSV statements still keep their column mapping but go through the same
preview, categorisation, transfer detection and duplicate checks.

### How to set up

1. Add each bank or card under **Finance → Accounts** with its opening balance and, optionally,
   the last 4 digits of the account or card number. The last 4 digits are used to spot transfers
   between your own accounts and credit-card bill payments.
2. Open **Finance → Import → Bank statement PDF**, choose the target account, upload the PDF
   (enter the password if it is locked) and choose **Read statement**.
3. Review the preview: category and type per row, New / Duplicate / Possible duplicate /
   Transfer chips, bulk actions (**Skip duplicates**, **Set category…**, **Always categorise like
   this**) and the balance check against Lifevels's balance on the statement date.
4. Confirm to import everything in one database transaction. Transfer candidates become
   transfers between accounts instead of spending; re-importing an overlapping statement shows
   already-imported rows as duplicates.

Auto-categorisation uses built-in merchant keywords (Swiggy → Food, Uber → Transport, and so on)
plus your own rules on **Finance → Categories → Auto-categorise rules** (contains or starts
with). Your rules win over the built-in defaults. Imported rows store a stable key in
`transactions.import_key` / `fin_transfers.import_key` for deduplication; a manual transaction on
the same account, date, amount and type is shown as a possible duplicate, unchecked by default.

## Gmail bank alerts

Reads bank transaction alert emails from your own Gmail account and turns them into transactions
to review in **Finance → Alerts to review**. Only messages from the configured sender addresses
with words like debited, credited, spent, withdrawn or UPI are checked; the Gmail query also uses
`after:` the last check time. Parsers cover invented samples of HDFC (UPI and card), SBI, ICICI,
Axis and Kotak alert formats plus a generic amount + debited/credited + a/c XX1234 fallback;
sender addresses and alert formats can differ by bank and can be edited on **Settings →
Integrations**. Only parsed fields are stored in `alert_inbox`; the email body is never saved or
logged. Unrecognised alert-like emails show as “Couldn't read” with the subject only so you can
ignore them.

This feature is **off by default** and **owner only**: it runs only when
`GMAIL_ALERTS_ENABLED=true` in `.env` and the signed-in user has the `owner` role. The OAuth
connect route, sync job and UI all check both on the server. Without the flag no Gmail code path
runs and the Gmail UI is hidden. `gmail.readonly` is a **restricted** Google scope: it is fine
for your own account as a test user in a Google Cloud app in Testing mode, but offering it to
other users needs Google's verification and a **paid third-party security assessment (CASA)**.

### How to set up

1. In the [Google Cloud Console](https://console.cloud.google.com/) create (or pick) a project,
   enable the **Gmail API** (APIs & Services → Library) and configure the OAuth consent screen
   as External with your own Google account as a test user.
2. Create (or reuse) a **Web application** OAuth client and add the redirect URI
   `<APP_URL>/api/integrations/gmail/callback` (or
   `http://localhost:4120/api/integrations/gmail/callback` locally). The shared
   `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` from sign-in are used.
3. Add `GMAIL_ALERTS_ENABLED=true` to `.env` and restart the app. Tokens are stored encrypted
   with AES-256-GCM using `SESSION_SECRET` in your own `integrations` table (provider
   `gmail_alerts`), separate from Calendar and sign-in.
4. Open **Settings → Integrations → Gmail bank alerts**, click **Connect Gmail**, then review
   senders and auto-accept toggles (off by default). A per-user `gmail-alerts-sync` job checks
   every 10 minutes; **Check now** is also available. If Google revokes access the card shows
   **Reconnect Gmail**. **Disconnect** removes the stored tokens.
5. Open **Finance → Alerts to review** (also linked from **Finance → Transactions** as
   “Review N alerts”). Each alert is auto-mapped to an account by the last 4 digits and
   auto-categorised with the shared rules. Accept, Edit (date, type, amount, narration, account,
   category), Ignore, **Accept all**, **Always categorise like this** or toggle per-sender
   auto-accept. Accepting creates a normal transaction via `createTransaction` with no import
   key, so a later bank statement import flags the same entry as a _possible duplicate_ instead
   of double counting. Card-bill payments and own-account moves become transfers through the
   shared transfer detection and are shown as transfers in the inbox.

Optional test-only overrides: `GMAIL_API_BASE` (default `https://gmail.googleapis.com`) and
`GMAIL_OAUTH_BASE` point the integration at a local fake Gmail/OAuth server in tests.

## Strava integration

Imports your Strava activities into Gym and Hobbies: runs, walks, rides, swims and hikes become
cardio workouts; weight training and yoga become strength/mobility sessions; racket and ball
sports log to the matching hobby tracker (for example Badminton) or a generic sport workout.
duration, distance, heart rate and calories are kept. XP is awarded once per Strava activity,
active quests progress from imported workouts, and a possible duplicate with a manual workout
shows a **Merge** option in **Settings → Integrations**. Tokens are encrypted at rest with
`SESSION_SECRET`.

### How to set up

1. Go to [strava.com/settings/api](https://www.strava.com/settings/api), create an API
   application, and set **Authorization Callback Domain** to your domain (use `localhost` for
   local development; no path or scheme).
2. Add the redirect URI shown in **Settings → Integrations**:
   `https://<your-domain>/api/integrations/strava/callback`
   (or `http://localhost:4120/api/integrations/strava/callback` locally).
3. Put the client ID, client secret and a random verify token in `.env`:
   `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_WEBHOOK_VERIFY_TOKEN`.
4. Set `STRAVA_WEBHOOK_VERIFY_TOKEN` to any long random string. When `APP_URL` is a public
   `https://` URL, connecting Strava creates the app-wide webhook subscription automatically at
   `<APP_URL>/api/integrations/strava/webhook`; updates and deletes are then pushed by Strava.
   Without webhooks (or without a public URL) a per-user `strava-sync` job polls every 30
   minutes, and **Sync now** is always available.
5. Restart the app, open **Settings → Integrations**, and click **Connect Strava**. The first
   import covers the last 30 days.

New Strava API apps start in **Single Player Mode**, so only the developer's own account can
connect. To let more people connect, self-upgrade to 10 athletes from the API dashboard, or ask
Strava for a review (approval can take time). Disconnecting removes the stored tokens and you
can choose whether to keep or remove the imported workouts. Deauthorizing Lifevels inside
Strava removes the tokens and the athlete mapping on the next webhook event.

Optional overrides: `STRAVA_API_BASE` (default `https://www.strava.com/api/v3`) and
`STRAVA_OAUTH_BASE` (default `https://www.strava.com`) point the integration at a local fake
server in tests.

## Guided tours, setup checklist, What's new and comeback reminders

First-run guidance and gentle nudges, all stored per user in the `settings` table. No extra
environment variables are needed; `driver.js` (MIT) is bundled for the tours.

### How to set up

1. **Guided tours:** after the welcome wizard, each of Dashboard, Today, Goals, Finance and Gym
   shows a short tour once on the first visit. Replay any tour from **Settings → Preferences →
   Product tours**, use **Replay all**, or run **⌘K → "Take a tour of this page"** on a page with
   a tour. `?tour=<id>` starts a tour on demand. On phones the steps appear as a compact card at
   the top or bottom of the screen so the highlighted action stays visible.
2. **Setup checklist:** the Dashboard card tracks nine steps (theme, yearly goal, tracker,
   budget, account, first expense, first workout or tracker entry, first task, Hunter name),
   each worth 25 XP, plus 100 XP when all nine are done. Connect Calendar is optional and never
   blocks completion. Dismiss it any time; **Settings → Preferences → Show setup checklist**
   brings it back.
3. **What's new:** after sign-in, users see the latest release notes once per version (never
   during the wizard). Dismissing stores `whatsnew.seen_version`; release notes live in
   `src/lib/changelog.ts`.
4. **Comeback reminders:** add `onboarding.status` (`pending`, `in_progress`, `completed` or
   `skipped`) via the welcome flow to enable the day 2, 3 and 7 nudges at 19:00 local time.
   They send a push only when the user has a subscribed device and has logged nothing that day;
   accounts older than 14 days and legacy users with no onboarding status are skipped. Turn it
   off or change the time in **Settings → Notifications → Comeback nudge** (uses the same
   `VAPID_*` keys as other push reminders).

## UI audit tooling

Playwright-based visual and DOM audit (`scripts/ui-audit/`): full-page screenshots, horizontal
overflow, tap targets, tiny text, missing alt/accessible names, axe-core serious/critical
violations (injected via `page.addScriptTag`), console errors, failed requests, text truncation
and duplicate ids. It writes `shots/`, `findings.json`, `REPORT.md` (counts per route, worst
first) and area-named contact sheets (`sheets/<area>-<theme>-<desktop|mobile>-<n>.jpg`).
No environment variables are needed: the tool copies the supplied database, starts its own
production server on a free port and signs in through `POST /api/auth/test-login` with a
temporary owner account.

### How to set up

1. Create the demo database: `npm run db:seed-demo` (writes `data/demo.db`; the audit always
   copies it and never modifies the source).
2. Run the audit: `npm run ui:audit -- --db data/demo.db --out data/ui-audit/demo`.
3. For the empty state, create a fresh SQLite file (for example `: > data/empty.db`) and run
   `npm run ui:audit -- --db data/empty.db --out data/ui-audit/empty`. The server applies
   migrations and seeds defaults on first boot; onboarding is marked skipped for the run and
   `/welcome` is still audited.
4. Open `data/ui-audit/<name>/REPORT.md` and `data/ui-audit/<name>/sheets/`. Optional flags:
   `--routes a,b`, `--widths 360,390,768,1280,1600` (default), `--themes light,dark` (default),
   `--concurrency 4`, `--skip-build`, `--skip-sheets`, `--states`.
5. Audit interactive states (wizard steps, tours, dialogs, loading, empty and error states) with
   `npm run ui:audit -- --states --db data/demo.db --out data/ui-audit/states-demo` (and the same
   with `data/empty.db`). State coverage defaults to 390 and 1280px in light and dark, and writes
   `sheets/states-<area>-<theme>-<device>-<n>.jpg` plus `shots/state_*.png`.
6. Rebuild the final screenshot gallery (pages, features and `docs/reports/SCREENSHOTS.md`) after the audits with `npm run ui:gallery`.
7. The reduced regression guard runs in the e2e suite:
   `E2E_PORT=4911 npx playwright test e2e/37-ui-audit-smoke.spec.ts`.

## Deploy to VM

Tested checklist for Ubuntu 22.04+ (Docker Engine + Compose plugin). Commands are run as a
non-root user in the `docker` group; `sudo` is only needed on the lines that show it.

### 1. Install Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"
newgrp docker
docker --version && docker compose version
```

### 2. Clone and configure

```bash
sudo mkdir -p /opt/lifevels && sudo chown "$USER":"$USER" /opt/lifevels
git clone <repo> /opt/lifevels
cd /opt/lifevels
# creates .env with generated secrets; needs only Docker
docker run --rm -v "$PWD":/app -w /app node:22-alpine node scripts/setup-env.mjs
```

Edit `.env` (it lists what's left):

- `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS` for Google sign-in
  (see [Sign in with Google](#sign-in-with-google)), and/or `APP_PASSWORD`.
- `VAPID_SUBJECT=mailto:you@example.com` for push reminders; `COOKIE_SECURE=true` once HTTPS is on.
- Keep `DATABASE_PATH` unset or `/app/data/planner.db`; Compose overrides it to the mounted
  `./data` volume anyway.

### 3. Build and start

```bash
docker compose up -d --build
docker compose ps          # wait for app: (healthy); caddy starts after it
```

On first boot the app creates `/app/data/planner.db` inside the mounted host `./data`, applies
all Drizzle migrations, and seeds the default areas, finance categories, exercises, trackers,
quest template and settings. Both steps are idempotent, so restarts and upgrades leave existing
data untouched.

### 4. Verify the deployment

```bash
./scripts/smoke-deploy.sh   # health, Caddy proxy, non-root uid, seeded defaults
```

Or manually:

```bash
docker compose ps
curl -s -o /dev/null -w '%{http_code}\n' http://localhost/login   # 200
docker compose exec app id                                          # uid=1001(nextjs)
docker compose logs app | tail -30                                  # clean boot, seed counts
```

Open `http://<vm-ip>` from your phone and laptop, sign in, and check:
**Settings → Areas** (6 seeded areas), **Settings → Data & backups** (seed + run a backup),
and **Hobbies** (seeded trackers). A backup triggered there appears on the host at
`./data/backups/planner-YYYY-MM-DD.db`; the in-container nightly job (02:30 IST) writes to the
same directory and keeps 30 copies.

### 5. Firewall and optional private access

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw enable
sudo ufw status
```

- **Optional Tailscale (private-only):** `curl -fsSL https://tailscale.com/install.sh | sh &&
sudo tailscale up`, browse to the VM's Tailscale IP, then remove public HTTP:
  `sudo ufw delete allow 80/tcp`.
- **Domain + HTTPS later:** point an A/AAAA record at the VM, replace the `:80` block in
  `Caddyfile` with your domain (commented template is in the file), uncomment the `443` port
  mappings in `docker-compose.yml`, run `sudo ufw allow 443/tcp && sudo ufw allow 443/udp`,
  `docker compose up -d`, and set `COOKIE_SECURE=true` in `.env` before restarting.

### 6. Updating

```bash
cd /opt/lifevels
git pull
docker compose up -d --build
docker compose ps          # app: (healthy)
```

Existing data and backups live in `./data` and are preserved; new migrations run automatically
on boot, and if there are no new migrations the boot is a clean no-op. To roll back, check out
the previous commit and run `docker compose up -d --build` again (keep a copy of `./data`
before downgrading if a migration changed the schema).

### 7. Backup and off-site copy (optional)

- **In-app / in-container:** nightly `db.backup()` at 02:30 IST into `./data/backups`, kept for
  30 days; also runnable from **Settings → Data & backups**.
- **Host cron (extra copy, optional):**

  ```cron
  30 2 * * * /opt/lifevels/scripts/backup.sh >> /var/log/lifevels-backup.log 2>&1
  ```

- **Off-site (optional Litestream):** if you want continuous replication instead of nightly
  copies, run Litestream on the host (or as a sidecar) with its replica pointed at an S3/B2
  bucket and its database path at `/opt/lifevels/data/planner.db`, e.g. a
  `litestream replicate /opt/lifevels/data/planner.db s3://<bucket>/lifevels` systemd
  unit. SQLite runs in WAL mode, which Litestream handles. Alternatively keep it simple and
  `rsync -av --delete /opt/lifevels/data/backups/ backup-host:/srv/lifevels-backups/`
  from the same cron or a second line.

## Project structure

```
src/
├─ app/
│  ├─ (auth)/login/           # minimal password form
│  ├─ (lifeos)/               # Life OS shell: sidebar + pages
│  │  ├─ dashboard/           # year progress + Today / Goals / Gym / Finance
│  │  ├─ today, calendar, goals, tasks, hobbies, body, learning, finance, reviews, analytics
│  │  └─ settings/            # preferences, areas, notifications, integrations, data
│  ├─ (hunter)/gym/           # Hunter System placeholder (own dark layout)
│  ├─ api/                    # export, backups, push subscribe/test, Google OAuth
│  ├─ manifest.ts             # PWA manifest
│  ├─ layout.tsx              # fonts, ThemeProvider, PWA meta, service worker
│  └─ globals.css             # DESIGN.md tokens (light/dark)
├─ components/
│  ├─ ui/                     # shadcn-style primitives tuned to DESIGN.md
│  ├─ lifeos/                 # shell, sidebar, page header, sections, progress, tiles
│  └─ platform/               # palette, quick add, calendar list, PWA, quick actions
├─ lib/                       # money, dates (IST/ISO weeks), xp curve, zod schemas, auth
├─ server/
│  ├─ db/                     # schema (all modules), client, migrations runner
│  ├─ actions/                # auth server actions
│  ├─ jobs/                   # scheduler, registry, hooks, backups, export, reminders
│  ├─ integrations/           # web push, Google Calendar OAuth/sync/crypto
│  ├─ services/               # one stub file per domain for module workers
│  └─ settings.ts             # key/value settings helpers
├─ middleware.ts              # protects every route except /login and static assets
└─ instrumentation.ts         # migrations + scheduler at server start
public/                       # PWA icons, sw.js, offline.html
scripts/                      # migrate.ts, seed.ts, backup.sh, generate-icons.mjs
drizzle/                      # generated SQL migrations
```

## Modules

All modules are implemented against the full database schema (`src/server/db/schema.ts`) and
shared libraries (`src/lib/money.ts`, `src/lib/dates.ts`, `src/lib/xp.ts`,
`src/lib/schemas/`): goals & tasks, daily, trackers/body, finance, learning, gamification &
gym, analytics, reviews, settings and the Life OS shell. Platform features live in
`src/server/jobs`, `src/server/integrations` and `src/components/platform`; modules plug into
the scheduler through `addHook("dailyRollover" | "dayEnd" | "budgetAlert", fn)` in
`src/server/jobs/hooks.ts`.
