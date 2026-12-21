# Year Planner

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

## Local development

Requires Node 20+ (developed on Node 24) and npm. `pnpm` is not used.

```bash
cp .env.example .env        # set APP_PASSWORD and SESSION_SECRET
npm install
npm run db:migrate          # applies ./drizzle migrations to ./data/planner.db
npm run db:seed             # idempotent: areas, finance categories, exercises, trackers, quest template
npm run dev                 # http://localhost:3000
```

Open `http://localhost:3000` → redirected to `/login` → password from `.env` → `/dashboard`.
Migrations and first-boot default seeding also run automatically at server start
(`src/instrumentation.ts`).

### Scripts

| Script                        | What it does                                                         |
| ----------------------------- | -------------------------------------------------------------------- |
| `npm run dev`                 | Next dev server                                                      |
| `npm run build` / `npm start` | Production build / serve                                             |
| `npm run lint`                | ESLint (next/core-web-vitals + TypeScript)                           |
| `npm run format`              | Prettier                                                             |
| `npm run db:generate`         | Generate a migration from `src/server/db/schema.ts` into `./drizzle` |
| `npm run db:migrate`          | Apply pending migrations (`scripts/migrate.ts`)                      |
| `npm run db:seed`             | Idempotent seed (`scripts/seed.ts`)                                  |
| `npm run db:studio`           | Drizzle Studio                                                       |
| `npm run icons`               | Regenerate PWA PNG icons from `scripts/generate-icons.mjs` (sharp)   |
| `scripts/backup.sh`           | Host-side SQLite backup into `data/backups/`, keeps 30              |

### Environment

| Variable            | Purpose                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `APP_PASSWORD`      | Plain password; hashed in memory with bcrypt at boot              |
| `APP_PASSWORD_HASH` | Optional pre-hashed bcrypt password (takes precedence)            |
| `SESSION_SECRET`    | Secret for signing the session cookie (required)                  |
| `DATABASE_PATH`     | SQLite file path, default `./data/planner.db`                     |
| `COOKIE_SECURE`     | Optional `true` to force `Secure` cookies (auto-set behind HTTPS) |
| `BACKUP_DIR`        | Optional backup directory, default `<DATABASE_PATH dir>/backups`  |
| `VAPID_PUBLIC_KEY`  | Web Push public key (leave empty to disable push gracefully)      |
| `VAPID_PRIVATE_KEY` | Web Push private key                                              |
| `VAPID_SUBJECT`     | Push contact subject, e.g. `mailto:you@example.com`               |
| `GOOGLE_CLIENT_ID`  | Google OAuth client id (Calendar integration)                     |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret                                     |
| `GOOGLE_REDIRECT_URI` | Optional override; defaults to `<origin>/api/integrations/google/callback` |

Generate a hash: `node -e "console.log(require('bcryptjs').hashSync('your-password', 12))"`  
Generate a secret: `openssl rand -base64 48`

## Docker

```bash
cp .env.example .env        # fill APP_PASSWORD and SESSION_SECRET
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
  30 2 * * * /opt/year_planner/scripts/backup.sh >> /var/log/year-planner-backup.log 2>&1
  ```

- **Off-VM copy (optional):** `rsync -av --delete /opt/year_planner/data/backups/ backup-host:/srv/year-planner-backups/`
  from the same cron or a second line, e.g. `15 3 * * *`.

To restore locally: stop the app, replace `data/planner.db` with a backup (remove stale
`planner.db-wal`/`-shm`), then start the app again.

## Notifications (Web Push)

Settings → **Notifications** registers this browser for push and lets you enable/disable
reminders with times: morning daily quest (07:00), habits (20:00), evening journal (21:30),
and budget alerts (fired by hooks). On iPhone, add the PWA to the Home Screen first (iOS 16.4+).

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
   - `http://<vm-ip>/api/integrations/google/callback`
   - `http://localhost:3000/api/integrations/google/callback` (local dev)
5. Put the client id and secret in `.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   optionally `GOOGLE_REDIRECT_URI` to pin one redirect URI), restart the app, then open
   Settings → Integrations. The exact redirect URI is shown on that page.

Helpers for other modules (`src/components/platform/calendar.ts`):

- `getEventsForDate(date)` — cached events overlapping an IST date.
- `<CalendarEventsList date={today} />` — server component ready to mount on the daily page
  or dashboard.
- `createCalendarEvent({ title, start, end })` — push a planned gym/study block to the first
  selected calendar.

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
sudo mkdir -p /opt/year_planner && sudo chown "$USER":"$USER" /opt/year_planner
git clone <repo> /opt/year_planner
cd /opt/year_planner
cp .env.example .env
chmod 600 .env
```

Edit `.env`:

- `APP_PASSWORD` — the login password (or set `APP_PASSWORD_HASH` instead and leave it empty).
- `SESSION_SECRET` — generate with `openssl rand -base64 48`.
- Optional: `VAPID_*` for Web Push, `GOOGLE_*` for Calendar, `COOKIE_SECURE=true` once HTTPS is on.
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
cd /opt/year_planner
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
  30 2 * * * /opt/year_planner/scripts/backup.sh >> /var/log/year-planner-backup.log 2>&1
  ```

- **Off-site (optional Litestream):** if you want continuous replication instead of nightly
  copies, run Litestream on the host (or as a sidecar) with its replica pointed at an S3/B2
  bucket and its database path at `/opt/year_planner/data/planner.db`, e.g. a
  `litestream replicate /opt/year_planner/data/planner.db s3://<bucket>/year-planner` systemd
  unit. SQLite runs in WAL mode, which Litestream handles. Alternatively keep it simple and
  `rsync -av --delete /opt/year_planner/data/backups/ backup-host:/srv/year-planner-backups/`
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
