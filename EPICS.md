# Year Planner 2027 — Epics & Progress

Status: ⬜ todo · 🟨 in progress · ✅ done
Update this file as work lands. See PLAN.md for architecture.

| # | Epic | Target | Status | Progress |
|---|---|---|---|---|
| E1 | Foundation & infra | Dec 21 | ✅ | 8/8 |
| E2 | Life OS shell & dashboard | Dec 21–22 | ✅ | 6/6 |
| E3 | Goals & tasks | Dec 22 | ✅ | 7/7 |
| E4 | Daily page | Dec 23 | ✅ | 6/6 |
| E5 | Hobby trackers & body metrics | Dec 23 | ✅ | 6/6 |
| E6 | Finance (₹) | Dec 24 | ✅ | 7/7 |
| E7 | Learning | Dec 24 | ✅ | 5/5 |
| E8 | Gamification engine | Dec 25 | ✅ | 6/6 |
| E9 | Hunter System (gym) | Dec 25–26 | ✅ | 10/10 |
| E10 | Analytics | Dec 26 | ✅ | 8/8 |
| E11 | Reviews | Dec 26 | ✅ | 3/3 |
| E12 | PWA, backups & deploy | Dec 27 | 🟨 | 5/7 (VM deploy pending) |
| E13 | Google Calendar integration | Week 2 | ✅ | 5/5 |
| E14 | Polish & 2027 launch | Week 2 | 🟨 | 3/5 (your data + go-live) |
| E15 | Productivity UX (gap fill) | Dec 22–27 | ✅ | 7/7 |
| E16 | Accounts, spending & investments | Dec 21 | ✅ | 7/7 |

---

## E1 · Foundation & infra
**Goal:** A running app skeleton with DB, auth and Docker.
- ✅ E1.1 Scaffold Next.js 15 + TypeScript + Tailwind + shadcn/ui + ESLint/Prettier
- ✅ E1.2 Drizzle + SQLite (WAL) client, migration setup
- ✅ E1.3 Full schema for all modules (PLAN.md §4) + first migration
- ✅ E1.4 Single-user auth: password hash in env, session cookie, middleware guard, login page
- ✅ E1.5 Shared libs: date utils (IST, ISO weeks), ₹ formatter (paise ↔ rupees), zod schemas
- ✅ E1.6 Seed script: default areas, finance categories, exercises
- ✅ E1.7 Dockerfile + docker-compose (app + Caddy) + .env.example
- ✅ E1.8 git init, README with run instructions

**Done when:** `docker compose up` serves a login page and a protected empty dashboard.

## E2 · Life OS shell & dashboard
**Goal:** Notion-style navigation and home page.
- ✅ E2.1 Sidebar (collapsible, emoji/icon pages), top bar, breadcrumbs
- ✅ E2.2 Light/dark theme, Notion-like typography and spacing
- ✅ E2.3 Reusable views: table, board, calendar, progress bar, page header
- ✅ E2.4 Areas management (Settings)
- ✅ E2.5 Dashboard: today snapshot (top 3, tasks, habits), year progress, gym level card
- ✅ E2.6 Mobile layout (bottom nav / drawer)

**Done when:** All module pages are reachable and the dashboard renders on phone and desktop.

## E3 · Goals & tasks
**Goal:** Year → quarter → month → week goal cascade, plus tasks.
- ✅ E3.1 Goal CRUD with level, area, parent, period, target/unit
- ✅ E3.2 Year view (goals by area) and drill-down to quarter, month, week
- ✅ E3.3 Progress roll-up: child goals and tasks feed parent progress
- ✅ E3.4 Metric-bound goals (`gym.sessions.count`, `finance.savings.total`, `learning.hours.sum`, tracker sums)
- ✅ E3.5 Task CRUD: priority, due date, goal link, status
- ✅ E3.6 Task views: Today / Upcoming / Backlog / Board
- ✅ E3.7 Weekly planning page (pick this week's goals and tasks)

**Done when:** A 2027 goal can be broken down to weekly goals and shows live progress.

## E4 · Daily page
**Goal:** One page per day to plan and reflect.
- ✅ E4.1 `/daily/[date]` with prev/next navigation and calendar picker
- ✅ E4.2 Top 3 goals for the day
- ✅ E4.3 Today's tasks + habit check-ins inline
- ✅ E4.4 Wins / achievements list
- ✅ E4.5 Mood and energy (1–5) + journal (markdown)
- ✅ E4.6 Quick-add bar (task / win / expense / log)

**Done when:** A full day can be planned and reviewed from one page in under 2 minutes.

## E5 · Hobby trackers & body metrics
**Goal:** Generic trackers for badminton, reading, meditation, etc., plus body stats.
- ✅ E5.1 Tracker CRUD (bool / count / duration / number, unit, target per day/week/month)
- ✅ E5.2 Log entry UI + history list
- ✅ E5.3 Per-tracker page: streaks, year heatmap, target completion
- ✅ E5.4 Badminton preset (duration, matches, wins)
- ✅ E5.5 Body metrics log (weight, body fat, measurements, sleep, steps)
- ✅ E5.6 Body trend charts vs. targets

**Done when:** Badminton and weight can be logged with streaks and charts showing.

## E6 · Finance (₹)
**Goal:** Know where the money goes and track savings.
- ✅ E6.1 Categories (income/expense) management
- ✅ E6.2 Transactions CRUD, filter by month/category, fast entry
- ✅ E6.3 Recurring transactions (rent, SIPs, subscriptions)
- ✅ E6.4 Monthly budgets per category with near/over-limit warnings
- ✅ E6.5 Savings goals + contributions
- ✅ E6.6 Monthly summary: income, expense, savings rate
- ✅ E6.7 CSV import (bank statement), stretch

**Done when:** A month of spending can be logged and compared against budgets.

## E7 · Learning
**Goal:** Track learning across fields.
- ✅ E7.1 Learning fields CRUD (AI/ML, System Design, …)
- ✅ E7.2 Items (course / book / topic / project), status, progress %
- ✅ E7.3 Study session logging (minutes + notes)
- ✅ E7.4 "Today I learned" notes feed
- ✅ E7.5 Field page: hours, items done, heatmap

**Done when:** Study time per field is visible and courses show progress.

## E8 · Gamification engine
**Goal:** Shared XP system behind everything.
- ✅ E8.1 `xp_events` service: `award(event)` with rules per module
- ✅ E8.2 Level curve (`100 × level^1.5`) and rank thresholds (E → S)
- ✅ E8.3 Stats (STR/AGI/VIT/END) derived from exercise mapping + allocated points
- ✅ E8.4 Streak calculator (shared by trackers and gym)
- ✅ E8.5 Achievements registry + unlock checks
- ✅ E8.6 Recalculate-all command (rebuild levels from events)

**Done when:** Logging anything awards XP and levels are correct after a full recalculation.

## E9 · Hunter System (gym)
**Goal:** RPG-style gym tracker that makes you want to train.
- ✅ E9.1 Separate dark layout: navy + cyan glow, system font, scanline FX
- ✅ E9.2 Status window (level, rank, title, XP bar, stats, allocate points)
- ✅ E9.3 Workout logger: exercises, sets, reps, weight, duration; templates
- ✅ E9.4 Exercise library (muscle group → stat mapping)
- ✅ E9.5 Daily Quest: template, midnight generation, live progress, clear reward
- ✅ E9.6 Penalty Zone: failed quest at 23:59 means banner, streak reset, XP debt
- ✅ E9.7 Dungeons: weekly challenges with big XP
- ✅ E9.8 Personal records detection + "Achievement unlocked" pop-ups
- ✅ E9.9 System notification component (typing effect) + level-up/rank-up animations + sound toggle
- ✅ E9.10 Gym history + titles/achievements page

**Done when:** A workout logged on the phone triggers XP, quest progress and a level-up animation.

## E10 · Analytics
**Goal:** One page to understand the whole year.
- ✅ E10.1 Year-in-progress: % year elapsed vs. % goals done
- ✅ E10.2 Goal progress by area + life-balance radar
- ✅ E10.3 Year heatmaps (overall, per tracker, gym, learning)
- ✅ E10.4 Streaks table (current / best)
- ✅ E10.5 Tasks per week + mood/energy trends
- ✅ E10.6 Finance charts: income vs. expense, category donut, budget vs. actual, savings curve
- ✅ E10.7 Body + learning + gym charts (XP over time, volume per muscle, PR timeline)
- ✅ E10.8 Date-range filter (week / month / quarter / year)

**Done when:** Every module has at least one meaningful chart on the analytics page.

## E11 · Reviews
- ✅ E11.1 Weekly review template (wins, misses, next week focus) with auto-filled stats
- ✅ E11.2 Monthly and quarterly review templates
- ✅ E11.3 Review history list

## E12 · PWA, backups & deploy
- ✅ E12.1 PWA manifest, icons, service worker, installable on phone
- ✅ E12.2 Scheduler (node-cron) wired: daily quests, penalties, backups
- ✅ E12.3 Nightly SQLite backup, keep 30
- ✅ E12.4 Data export (JSON/CSV)
- ✅ E12.5 Caddyfile: HTTP on IP now, domain + HTTPS later
- ⬜ E12.6 Deploy to VM, firewall / Tailscale guidance
- ⬜ E12.7 Smoke test on VM (phone + desktop)

## E13 · Google Calendar integration (week 2)
- ✅ E13.1 Google Cloud OAuth client + connect/disconnect in Settings
- ✅ E13.2 Encrypted token storage + refresh
- ✅ E13.3 Show today's events on daily page and dashboard
- ✅ E13.4 Push planned gym/study blocks to calendar
- ✅ E13.5 Periodic sync job

## E14 · Polish & 2027 launch
- ⬜ E14.1 Enter 2027 goals, trackers, budgets, daily quest template
- ✅ E14.2 Empty states, loading states, error handling
- ✅ E14.3 Performance pass (phone)
- ✅ E14.4 Bug bash
- ⬜ E14.5 🚀 Go live: 1 Jan 2027

---

## E15 · Productivity UX (gaps found in review)
- ✅ E15.1 Command palette (⌘K / Ctrl+K): jump to any page, quick-add task/expense/log/win
- ✅ E15.2 Global quick-add FAB on mobile (one-tap log for gym, expense, habit, win)
- ✅ E15.3 Recurring tasks & habits (daily / weekdays / weekly / custom)
- ✅ E15.4 Reminders: browser/PWA push for daily quest, habits, evening journal, budget alerts
- ✅ E15.5 Year calendar view (365-day grid; click a day to open its daily page)
- ✅ E15.6 Settings: profile, timezone (Asia/Kolkata), week start (Mon), currency (₹), password change
- ✅ E15.7 Vision / "2027 theme" page: one-line year theme, vision statements per area, pinned on dashboard

## E16 · Accounts, spending & investments
- ✅ E16.1 Accounts (savings, current, credit card, cash, wallet) with opening balance and live balance
- ✅ E16.2 Parts (pockets) inside an account, owned by me or held for others (e.g. a friends-group fund)
- ✅ E16.3 Transfers between accounts and parts; card bill payments; never counted as spending
- ✅ E16.4 Account (and part) on every transaction, recurring rule and CSV import; assign old labels
- ✅ E16.5 Spending by day, week and month with account and category filters
- ✅ E16.6 Investments of any type (SIP/MF, stocks, FD, PPF, EPF, NPS, gold, custom): add money, withdraw, update value, SIP rules
- ✅ E16.7 Net worth (excludes money held for others, subtracts card dues) on Finance, Dashboard and Analytics

## Backlog (post-launch)
- Bank integration (Account Aggregator) or **bank statement PDF upload → auto-extract transactions**
- Domain + HTTPS
- Telegram quick-log bot ("gym 1h chest", "spent 450 food")
- Google Fit / Health Connect sync (steps, weight)
- Strava import
- More themes for other modules
