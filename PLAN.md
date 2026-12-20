# Year Planner 2027 — Plan & Architecture

Personal, single-user life planner. Notion Life OS–style UI for everything,
plus a gamified "Hunter System" RPG mode for the gym tracker.
Self-hosted on a VM. Currency: INR (₹). Target launch: 1 Jan 2027.

---

## 1. Tech stack

| Layer | Choice | Reason |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** | UI + API in one codebase; Server Actions for mutations |
| UI | **Tailwind CSS + shadcn/ui + lucide icons** | Clean Notion-like look fast |
| Gym mode FX | **Framer Motion** + custom CSS (glow, scanlines) | System pop-ups, level-up animations |
| Charts | **Recharts** + custom SVG heatmap | All analytics visuals |
| Database | **SQLite** (WAL mode) via **Drizzle ORM** | Single file, zero ops, easy backup |
| Auth | Single-user password (argon2 hash in env) + signed session cookie | Simple, secure enough for personal |
| Validation | **Zod** | Shared between forms and server actions |
| Jobs | **node-cron** inside the app | Daily quest generation, penalties, calendar sync, backups |
| PWA | next-pwa manifest + service worker | Install on phone |
| Deploy | **Docker Compose** (app + Caddy) | `docker compose up -d`; Caddy adds HTTPS once domain exists |
| Integrations | Google Calendar API (OAuth2) | Phase 2 |

---

## 2. System architecture

```
                ┌──────────────────────── VM (Ubuntu + Docker) ───────────────────────┐
 Browser /      │                                                                     │
 Phone PWA ───► │  Caddy :80/:443  ──►  Next.js app :3000                              │
                │  (reverse proxy,       ├─ UI (React Server Components)               │
                │   auto-HTTPS later)    │    ├─ Life OS shell (Notion style)          │
                │                        │    └─ Hunter System (gym, RPG theme)        │
                │                        ├─ Server Actions / Route handlers (API)      │
                │                        ├─ Domain services                            │
                │                        │    goals · tasks · daily · trackers ·       │
                │                        │    finance · learning · body · gym ·        │
                │                        │    gamification (XP/levels/quests) ·        │
                │                        │    analytics (aggregations)                 │
                │                        ├─ Integrations (Google Calendar)             │
                │                        └─ Scheduler (node-cron)                      │
                │                               │                                      │
                │                     ./data/planner.db  (SQLite, volume)              │
                │                     ./data/backups/    (nightly copies, 30 kept)     │
                └─────────────────────────────────────────────────────────────────────┘
                                                │ OAuth2
                                                ▼
                                       Google Calendar API
```

Design rules:
- **Monolith.** One Next.js process and one DB file, so there are no microservices to run.
- **Events → XP.** Every log (workout, study session, task done, budget kept)
  goes through `gamification.award(event)`, which writes an `xp_events` row.
  Levels and stats are computed from those rows, so they can always be recalculated.
- **Goals can auto-track.** A goal can be bound to a metric source
  (e.g. `gym.sessions.count`, `finance.savings.total`, `learning.hours.sum`) and
  its progress is computed from that source, not typed in by hand.

---

## 3. Project structure

```
year_planner/
├─ docker-compose.yml, Dockerfile, Caddyfile, .env.example
├─ drizzle/                    # migrations
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/
│  │  ├─ (lifeos)/             # Notion-style layout + sidebar
│  │  │  ├─ dashboard/         # home: today + year overview
│  │  │  ├─ goals/             # year / quarter / month / week views
│  │  │  ├─ tasks/
│  │  │  ├─ daily/[date]/      # daily page
│  │  │  ├─ finance/           # transactions, budgets, savings
│  │  │  ├─ learning/          # fields, items, sessions
│  │  │  ├─ hobbies/           # generic trackers (badminton, reading…)
│  │  │  ├─ body/              # weight, measurements, sleep
│  │  │  ├─ reviews/
│  │  │  ├─ analytics/
│  │  │  └─ settings/          # areas, categories, integrations
│  │  └─ (hunter)/gym/         # separate dark RPG layout
│  │     ├─ status/            # status window
│  │     ├─ quests/            # daily quest, dungeons
│  │     ├─ log/               # workout logger
│  │     └─ records/           # PRs, achievements
│  ├─ components/{ui,lifeos,hunter,charts}/
│  ├─ server/
│  │  ├─ db/{schema.ts,client.ts}
│  │  ├─ services/             # one file per domain
│  │  ├─ gamification/         # xp rules, level curve, ranks, quests
│  │  ├─ integrations/google/
│  │  └─ jobs/                 # cron tasks
│  └─ lib/                     # auth, dates, currency (₹ formatter), zod schemas
└─ scripts/{seed.ts,backup.sh}
```

---

## 4. Data model (SQLite)

**Core planning**
- `areas` (id, name, icon, color): Health, Career, Finance, Learning, Hobbies, Relationships
- `goals` (id, title, area_id, level[year|quarter|month|week], parent_id, period_start,
  period_end, status, target_value, unit, metric_source, manual_progress)
- `tasks` (id, title, goal_id, area_id, priority, due_date, status, done_at)
- `daily_entries` (date PK, top3 json, mood 1–5, energy 1–5, journal)
- `wins` (id, date, text, area_id)
- `reviews` (id, type[week|month|quarter|year], period_start, answers json)

**Trackers (hobbies / habits, generic)**
- `trackers` (id, name, icon, area_id, kind[bool|count|duration|number], unit,
  target_value, target_period[day|week|month], active)
- `tracker_logs` (id, tracker_id, date, value, note)

**Body**
- `body_metrics` (id, date, weight, body_fat, waist, chest, arm, sleep_hours, steps)

**Learning**
- `learning_fields` (id, name, icon, color)
- `learning_items` (id, field_id, type[course|book|topic|project], title, status,
  progress_pct, url, started_at, finished_at)
- `learning_sessions` (id, item_id, date, minutes, notes)

**Finance (₹, stored as integer paise)**
- `fin_categories` (id, name, type[income|expense], icon)
- `transactions` (id, date, amount_paise, category_id, account, note, recurring_id)
- `budgets` (id, category_id, month, limit_paise)
- `savings_goals` (id, name, target_paise, deadline) + `savings_entries`

**Gym / Hunter System**
- `exercises` (id, name, muscle_group, stat[STR|AGI|VIT|END])
- `workouts` (id, date, type, duration_min, notes, xp_awarded)
- `workout_sets` (id, workout_id, exercise_id, set_no, reps, weight_kg)
- `personal_records` (exercise_id, metric, value, date)
- `quests` (id, date, kind[daily|dungeon|weekly], title, requirements json,
  status[active|cleared|failed], reward_xp, penalty)

**Gamification (shared)**
- `xp_events` (id, ts, module, source_id, xp, stat, reason)
- `achievements` (id, key, unlocked_at)
- Derived (computed, not stored): level, rank, stat points, streaks

**Integrations**
- `integrations` (provider, tokens_encrypted, settings json)
- `calendar_events_cache` (id, start, end, title, source)

---

## 5. Hunter System (gym) mechanics

- **Level curve:** XP to next level = `100 × level^1.5`
- **Ranks by level:** E (1–9) · D (10–19) · C (20–34) · B (35–49) · A (50–69) · S (70+)
- **XP sources:** workout base 50 + 1/min + volume bonus; PR +100; daily quest cleared +150;
  dungeon (weekly challenge) +500; 7-day streak multiplier ×1.2
- **Stats:** each exercise maps to STR/AGI/VIT/END; +1 stat point per level to allocate
- **Daily Quest:** generated 00:00 from your template (e.g. 100 push-ups, 100 squats,
  100 sit-ups, 5 km run), scaled by rank
- **Penalty:** if the quest isn't cleared by 23:59, then "Penalty Zone" banner, streak reset, XP debt
- **Titles & achievements:** "First Blood", "Iron Will (30-day streak)", PR milestones
- **UI:** dark navy, cyan glow borders, monospace system text, typing-in notification
  pop-ups, level-up full-screen animation, sound effects (toggle)
- Original design *inspired by* the genre; no copyrighted characters, logos or art.

---

## 6. Analytics page

- Year-in-progress: % of year elapsed vs. % of goals achieved
- Goal progress bars by area, plus a radar chart of life-area balance
- Year heatmaps: all activity, per tracker, gym, learning
- Streaks (current / best) per tracker
- Tasks completed per week; mood and energy trend lines
- Finance: income vs. expense per month, category donut, budget vs. actual, savings curve
- Body: weight and measurement trends vs. target
- Learning: hours per field, items finished
- Gym: XP and level over time, volume per muscle group, PR timeline

---

## 7. Delivery plan

| Day | Date | Deliverable |
|---|---|---|
| 1 | Dec 21 | Scaffold, Docker, DB schema + migrations, auth, Life OS shell (sidebar, theme, dark mode) |
| 2 | Dec 22 | Areas, goal hierarchy (year → week), tasks, dashboard v1 |
| 3 | Dec 23 | Daily page (top 3, tasks, habits, wins, mood, journal), generic trackers/hobbies, body metrics |
| 4 | Dec 24 | Finance (transactions, categories, budgets, savings), learning module |
| 5 | Dec 25 | Gamification engine + Hunter System gym mode (status, log, quests, level-up) |
| 6 | Dec 26 | Hunter System polish (penalties, PRs, achievements, animations) + analytics page |
| 7 | Dec 27 | PWA, backups, seed 2027 goals, deploy to VM, fixes |
| Week 2 | Dec 28–Jan 3 | Google Calendar integration, polish, bugs, then live for 2027 |

**Later:** domain + HTTPS (just set the domain in the Caddyfile), Telegram quick-log bot,
Google Fit / Health Connect, bank CSV import.

---

## 8. Deployment

```bash
# on VM
git clone <repo> && cd year_planner
cp .env.example .env      # APP_PASSWORD_HASH, SESSION_SECRET, GOOGLE_* (later)
docker compose up -d      # served on http://<vm-ip>
```

- Until you have a domain: Caddy serves plain HTTP on the VM IP. Restrict access with
  the VM firewall or Tailscale if possible.
- Once you have a domain: change `:80` to `planner.yourdomain.com` in the Caddyfile and HTTPS is automatic.
- Backups: nightly `sqlite3 .backup` into `data/backups/`, keeping 30. Optionally rsync off-VM.
