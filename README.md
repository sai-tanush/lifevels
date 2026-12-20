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
Migrations also run automatically at server start (`src/instrumentation.ts`).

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

### Environment

| Variable            | Purpose                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `APP_PASSWORD`      | Plain password; hashed in memory with bcrypt at boot              |
| `APP_PASSWORD_HASH` | Optional pre-hashed bcrypt password (takes precedence)            |
| `SESSION_SECRET`    | Secret for signing the session cookie (required)                  |
| `DATABASE_PATH`     | SQLite file path, default `./data/planner.db`                     |
| `COOKIE_SECURE`     | Optional `true` to force `Secure` cookies (auto-set behind HTTPS) |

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
- Seed defaults once the container is healthy. The host seed script targets the same
  `./data` volume: `npm run db:seed` (it applies migrations first, then inserts the
  default areas, categories, exercises, trackers, quest template and settings).

Backups: copy `./data/planner.db` (and `-wal`/`-shm`) or use `sqlite3 data/planner.db ".backup
data/backups/planner-$(date +%F).db"`.

## Project structure

```
src/
├─ app/
│  ├─ (auth)/login/           # minimal password form
│  ├─ (lifeos)/               # Life OS shell: sidebar + pages
│  │  ├─ dashboard/           # year progress + Today / Goals / Gym / Finance
│  │  ├─ today, calendar, goals, tasks, hobbies, body, learning, finance, reviews, analytics
│  │  └─ settings/            # preferences, areas CRUD, account notes
│  ├─ (hunter)/gym/           # Hunter System placeholder (own dark layout)
│  ├─ layout.tsx              # fonts, ThemeProvider
│  └─ globals.css             # DESIGN.md tokens (light/dark)
├─ components/
│  ├─ ui/                     # shadcn-style primitives tuned to DESIGN.md
│  └─ lifeos/                 # shell, sidebar, page header, sections, progress, tiles
├─ lib/                       # money, dates (IST/ISO weeks), xp curve, zod schemas, auth
├─ server/
│  ├─ db/                     # schema (all modules), client, migrations runner
│  ├─ actions/                # auth server actions
│  ├─ services/               # one stub file per domain for module workers
│  └─ settings.ts             # key/value settings helpers
├─ middleware.ts              # protects every route except /login and static assets
└─ instrumentation.ts         # runs pending migrations at server start
scripts/                      # migrate.ts, seed.ts
drizzle/                      # generated SQL migrations
```

## Modules

The foundation ships the full database schema for every module (`src/server/db/schema.ts`),
shared libraries (`src/lib/money.ts`, `src/lib/dates.ts`, `src/lib/xp.ts`,
`src/lib/schemas/`), seed data, auth, the Life OS shell, a live dashboard v1 and settings.
Module pages other than the dashboard/settings are placeholders to be implemented by the
parallel module work (goals & tasks, daily, trackers/body, finance, learning, gamification &
gym, analytics, reviews).
