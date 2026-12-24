# Admin phase 3 — Activity capture, Overview analytics and live feed

Metadata-only product analytics for the super-admin. No task titles, journal text,
notes, amounts, emails or other per-user content are stored or displayed.

## What was added

### Activity capture (`src/server/admin/activity/`)

- `catalog.ts` — the closed vocabulary: `ACTIVITY_ACTIONS` (e.g. `task.created`,
  `task.completed`, `expense.logged`, `habit.checked`, `goal.updated`,
  `journal.saved`, `agent.chat`, `gym.logged`, `import.run`, `page.view`) and
  the fixed `ACTIVITY_AREAS` labels. Unknown actions/areas are rejected.
- `record.ts`
  - `recordActivity(userId, area, action)` queues metadata in memory and flushes
    every 5 s or at 200 buffered events into `activity_events` plus IST-day
    upserts in `activity_daily` (`user_id`, `day`, `area`, `count`).
  - `withActivity(action, fn)` is the thin server-action wrapper. It runs the
    action first and records only after it resolves; capture errors never affect
    the action.
  - `recordPageView(userId, area)` is called from the presence call site in
    `src/server/db/context.ts` and records one `page.view` per area change per
    user. Only known app areas are recorded: unknown/404 paths are ignored, and
    `/admin` visits count only for active owners.
  - `purgeActivityBefore(cutoff)` deletes old events and daily rollups (90 d).
- Wrapper applications (one-line style, no action refactors):
  tasks (`tasks/actions.ts`), goals (`goals/actions.ts`), habits
  (`trackers/actions.ts`, `daily/actions.ts`), finance + import
  (`finance/actions.ts`, `platform/actions.ts`), journal/reflection/wins
  (`daily/actions.ts`), gym (`(hunter)/gym/actions.ts`), body
  (`body/actions.ts`), learning (`learning/actions.ts`), calendar
  (`settings/integrations/actions.ts`), reviews (`reviews/actions.ts`),
  settings (`settings/actions.ts`) and agent chat (`server/actions/agent.ts`).

### Overview analytics (`GET /admin`)

The P1 cards (total users, active now, signups · 7 d, failed sign-ins · 24 h)
and Online now table are kept. New sections add:

- **Engagement**: DAU / WAU / MAU as distinct users from `activity_daily` using
  IST calendar days (today; last 7 days; last 30 days).
- **Growth & access**: 30-day signup bars, 14-day sign-in bars split into
  successful/failed from `login_events`, verified vs unverified accounts, and
  device split (last presence device, desktop/mobile).
- **Usage patterns**: top areas this week (Monday–today IST, summed from
  `activity_daily`) and a 7×24 peak-hours heatmap of IST weekday/hour from
  `activity_events` over the last 28 days.
- **Retention**: a simple 4-week cohort strip where each row is a signup week
  (Monday start) and cells show the share of that cohort with any recorded
  action in week N after signup.

All charts are lightweight SSR SVG/HTML with tokens from `DESIGN.md` (accent /
area colours, light + dark), `role="img"` labels, and text table fallbacks via
`<details>`. No client chart JS is shipped for the Overview.

### Activity live feed (`GET /admin/activity`)

- `ActivityLiveFeed` (client) renders recent events as
  `member m***@example.com created a task` / `opened Money` — never content,
  amounts or full email addresses.
- Auto-refreshes every 10 s while visible, with a Pause/Resume button
  (`aria-pressed`) and a status line.
- Filters by user (masked account picker), area and action; cursor pagination
  (`Load more`, 50 rows per page) via the guarded server action
  `loadActivityFeedAction`.
- Reads flush the pending buffer first, so actions appear immediately rather
  than waiting for the 5 s timer.

### Reusable user usage component

`src/components/admin/activity/user-usage.tsx` exports `<UserUsage userId>`
("Usage, last 30 days" by area, from `activity_daily`). P2 can mount it on the
user detail page. The user detail page does not exist yet on this branch, so no
mount was added here (TODO for P2 / merge time).

### Retention job

`src/server/admin/retention.ts` now also runs
`ACTIVITY_EVENT_RETENTION_DAYS = 90` and returns `activityEvents` /
`activityDaily` counts. The `admin-retention` job message includes them; login
events (180 d), presence (30 d) and audit (forever) are unchanged.

## Privacy boundary

- `activity_events` has only `id`, `user_id`, `area`, `action`, `created_at`;
  `activity_daily` only `user_id`, `day`, `area`, `count`, `updated_at`.
- The feed joins the system `users` table only for the masked email and role.
- The existing `src/server/admin/privacy.test.ts` stays green (no admin file
  reads per-user content tables or calls `getDb`).

## Tests

- `src/server/admin/activity/record.test.ts` — buffer flush, 200-event
  immediate flush, 5 s constant, upsert counts across flushes, IST midnight
  split, closed-enum/area guards, page.view area-change dedupe, `withActivity`
  fail-safety, 90-day purge.
- `src/server/admin/activity/analytics.test.ts` — DAU/WAU/MAU math across IST
  day boundaries, signups/verified/sign-ins/top areas/device/peak hours,
  retention cohorts, user usage 30-day window.
- `src/server/admin/activity/feed.test.ts` — masked rows, safe phrases, exact
  metadata fields, filters, cursor pagination, masked user options.
- `src/server/admin/activity/retention.test.ts` — retention job extension.
- `e2e/48-admin-activity.spec.ts` (port 4812) — a member creates a task and an
  expense; the owner filters the live feed by that member, sees
  `created a task`, `logged an expense`, `opened Money`, verifies pause and
  action filter, and checks the task title, expense note and amount never
  appear.

## Screenshots

Captured at 1280×900 and 390×844, light and dark; each PNG is under 150 KB.
Light/dark and desktop/mobile show the same metadata-only views.

| View | Light | Dark |
|---|---|---|
| Overview 1280 | ![overview light 1280](screenshots/activity/overview-light-1280.png) | ![overview dark 1280](screenshots/activity/overview-dark-1280.png) |
| Overview 390 | ![overview light 390](screenshots/activity/overview-light-390.png) | ![overview dark 390](screenshots/activity/overview-dark-390.png) |
| Feed 1280 | ![feed light 1280](screenshots/activity/feed-light-1280.png) | ![feed dark 1280](screenshots/activity/feed-dark-1280.png) |
| Feed 390 | ![feed light 390](screenshots/activity/feed-light-390.png) | ![feed dark 390](screenshots/activity/feed-dark-390.png) |

## Verification run

`npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`, and
`E2E_PORT=4812 npx playwright test e2e/48-admin-activity.spec.ts --workers=1`.
