# Lifevels testing reports

## Iteration 2 — mobile coverage, edge cases, unit tests

### Results

Run: `npm test` (Vitest pure/service logic) and `npm run test:e2e` (local Chrome, production
server on **port 4710**, fresh `data/e2e.db`).

| Project | Passed | Failed | Skipped | Total |
| --- | --- | --- | --- | --- |
| setup | 1 | 0 | 0 | 1 |
| desktop (1280×900) | 41 | 3 | 0 | 44 |
| mobile (Pixel 7, 412×915 touch) | 20 | 1 | 2 | 23 |
| **E2E total** | **62** | **4** | **2** | **68** |

**Unit tests (Vitest): 17 files, 122 tests — 121 passed, 1 failed** (the failure is the budget-XP app bug below).
New coverage: money formatting/parsing, date helpers (IST midnight, year boundary, ISO week 53/leap day),
task recurrence next-instance, tracker day/week/month streaks across week boundaries, metric resolvers
against a seeded temp DB, finance recurring occurrence clamping + `materializeRecurring` idempotency,
budget boundaries/XP, savings past deadline, analytics range/aggregation (`getAnalyticsData`),
quest generation idempotency, workout finish XP idempotency, level-up at the exact threshold, and
zod rejection across server actions.

Mobile now runs the shared core specs (`04-tasks`, `05-daily`, `08-hobbies`, `09-body`, `10-learning`,
`11-finance`, `13-gym`, `14-platform`, `15-responsive`) through the same DB-backed mobile project using
mobile-aware helpers (quick-add sticky button + sheet, inline-form vs sheet selectors, task action menu).
Desktop-only cases are tagged/skipped inside the shared specs: keyboard shortcuts and the first-run gym
awakening state. Security and edge-case specs (`16-edge-cases`, `17-security`) run on desktop.

### App bugs

#### 1. NEW — Budget-kept XP awards 10 XP instead of the 200 XP rule value

- Failing unit test: `src/server/services/finance.test.ts` — "budget XP > uses the ₹200 budget-kept XP rule value"
- Repro: seed a category + budget for a finished month that stayed under limit, then call
  `checkMonthBudgetXP(month)`.
- Expected: `award({ reason: "budget.month_kept" })` rule value **200 XP** (see `XP_RULES["budget.month_kept"]`).
- Actual: **10 XP** (falls back to `DEFAULT_XP`). `src/server/services/finance.ts:719` calls
  `award({ module: "finance", sourceId: month, reason: "finance.month_within_budget" })`, a reason key that
  does not exist in `src/server/gamification/award.ts:44-45` (`XP_RULES` has `"budget.month_kept": 200`).
  The same key mismatch affects finance transaction logs (`"finance.transaction_logged"` / `"expense.logged"`
  award default 10 instead of the `"transaction.log": 2` rule).

#### 2. NEW — CSV import accepts non-CSV files

- Failing spec: `e2e/16-edge-cases.spec.ts` — "CSV import rejects non-CSV files"
- Repro:
  1. Open `/finance/import`.
  2. Choose a `.txt` file (`text/plain`) containing CSV-shaped text (`Date,Description,Amount\n...`).
- Expected: file is rejected with a visible error alert (the UI asks for a CSV up to 5 MB).
- Actual: the file is parsed and mapped as CSV — "1 of 1 rows ready" appears with no error. `handleFile()` in
  `src/components/finance/import-wizard.tsx` checks only `file.size` (5 MB cap) and never validates the
  MIME type or `.csv` extension. (The >5 MB check itself works and is covered by the sibling test.)

#### 3. CARRIED FROM ITERATION 1 — Deleting a task offers no Undo toast

- Failing spec: `e2e/04-tasks.spec.ts` — "deleting a task supports undo" (fails on both desktop and mobile)
- Repro: quick-add a task in `/tasks?view=today`, delete it (desktop trash button or mobile task actions menu →
  Delete → confirm), then look for an `Undo` toast.
- Expected: deleting a task shows an Undo toast that restores the task.
- Actual: the task is removed immediately with no undo affordance (`TaskRow.remove()` in
  `src/components/planning/task-controls.tsx` calls `deleteTaskAction` without a toast/undo action).

#### 4. CARRIED FROM ITERATION 1 — Vision area statements show stale values after saving "Edit vision"

- Failing spec: `e2e/07-reviews-vision.spec.ts` — "vision theme and area statement persist" (desktop)
- Repro: with a year theme present, open `/vision`, click `Edit vision`, enter a `Health` statement and new theme,
  click `Save vision`.
- Expected: the new area statement appears immediately in the Area visions list.
- Actual: the row still shows `Write a vision for Health…` until a full page reload (value is persisted).
  `AreaVisionList` initialises `values` from props with `useState` and never syncs refreshed props
  (`src/components/planning/vision-area-list.tsx`).

#### Additional observation (worked around in tests, no dedicated failing test)

- **Mobile sheet form labels are mis-associated (duplicate field ids).** On `/body` and
  `/learning/[fieldId]` the hidden desktop form (`hidden md:block`) stays mounted alongside the mobile
  `ResponsiveSheet`, and both render the same ids (`body-date`, `body-weight`, `body-sleepHours`, …;
  `session-item`, `session-minutes`, `session-notes`). In the open sheet, `<label for>` resolves to the
  hidden desktop input, so tapping a label / `getByLabel` inside the sheet cannot find the visible field.
  Hints: `src/components/body/BodyLogForm.tsx`, `src/components/learning/LearningSessionLogger.tsx`,
  `src/components/lifeos/responsive-sheet.tsx`. Mobile tests currently select fields by name/id scoped to the
  sheet; the flows themselves work.

### Edge cases and security smoke covered

- Validation: empty task title, negative/zero/unsafe/non-integer/non-numeric amounts, 2-decimal paise rounding
  (`₹0.1+₹0.2` previews `= ₹0.30` and stores `amount_paise: 30`), budget 80%/100% boundaries,
  savings past deadline, over-5 MB CSV rejection. Server actions (finance, tasks, daily, trackers, body,
  learning, platform quick-add, gym) return `{ ok: false, error }` for invalid zod payloads without throwing.
- Formatting/dates: ₹99,999 / ₹1,00,000 / ₹1,00,00,000 Indian grouping, Dec 31 → Jan 1, ISO week 53 and
  Monday week starts, IST 23:59 vs 00:00 boundaries, leap day 2028-02-29, monthly recurring day 31 clamped to
  Feb 28/29 and Apr 30, tracker weekly streaks across year boundary, `materializeRecurring` idempotency,
  `/gym` opened twice same day keeps one quest and stable XP, double-submit workout finish keeps one XP event,
  level-up at exactly 100 XP.
- Security: all 10 `/api/*` method/path pairs redirect unauthenticated callers to `/login` (or 401);
  `/api/export/json` and `/api/export/csv` require auth and leak no data; export downloads work authenticated;
  push subscription routes reject malformed JSON/payloads with 400; XSS payloads in task title and journal
  render as text with no script execution or injected `<img>`.

### Commands

```bash
npm test                   # Vitest unit/service suite
npm run test:e2e           # Playwright desktop + mobile suite on :4710
npm run test:e2e:ui        # Playwright UI mode
npm run lint
npx tsc --noEmit
```

Notes: `playwright.config.ts` uses port `4710` (override with `E2E_PORT`), resets `data/e2e.db`, builds with
isolated build-time SQLite paths (`e2e/build-db-isolation.cjs`), and seeds via `e2e/global-setup.ts` +
`scripts/e2e-db.ts`. Shared-DB mobile specs reset only the rows they assert on (daily quest/PRs/body metrics/
budgets/reflection) so desktop and mobile runs stay independent.

---

# Lifevels E2E suite — testing iteration 1

## Results

Run: `npm run test:e2e` (local Chrome, production server on port 4700, fresh `data/e2e.db`).

| Project | Passed | Failed |
| --- | --- | --- |
| setup | 1 | 0 |
| desktop (1280×900) | 34 | 2 |
| mobile (Pixel 7, 412×915 touch) | 2 | 0 |
| **Total** | **37** | **2** |

Both remaining failures are app bugs. The mobile project runs `e2e/15-responsive.spec.ts`; desktop runs the full flow suite.

## App bugs

### 1. Deleting a task offers no Undo toast

- Failing spec: `e2e/04-tasks.spec.ts` — "deleting a task supports undo"
- Repro:
  1. Open `/tasks?view=today` and quick-add a task.
  2. Hover the task row, click the trash button, confirm `Delete`.
  3. The task is removed, but no toast with an `Undo` action appears (other deletes, e.g. finance transactions and wins, do offer Undo).
- Expected: deleting a task shows an Undo toast that restores the task.
- Actual: the task is deleted immediately with no undo affordance (`TaskRow.remove()` in `src/components/planning/task-controls.tsx` calls `deleteTaskAction` without a toast/undo action).

### 2. Vision area statements show stale values after saving "Edit vision"

- Failing spec: `e2e/07-reviews-vision.spec.ts` — "vision theme and area statement persist"
- Repro:
  1. Create a year theme first (so `/vision` renders the Area visions list).
  2. Open `/vision`, click `Edit vision`, type a statement for `Health` (and a new theme), and click `Save vision`.
  3. The year theme/statement update, but the Health area row still shows `Write a vision for Health…` until a full page reload. The value is saved (it appears after reload).
- Expected: the newly saved area statement appears immediately in the Area visions list.
- Actual: `AreaVisionList` initialises `values` from props with `useState` and never syncs when refreshed server props arrive (`src/components/planning/vision-area-list.tsx`); a reload shows the saved statement.

## Commands

```bash
npm run test:e2e          # full suite (builds + serves production on :4700)
npm run test:e2e:ui       # Playwright UI mode
npm run lint
npx tsc --noEmit
```

Notes: `playwright.config.ts` resets `data/e2e.db`, builds with isolated build-time SQLite paths (`e2e/build-db-isolation.cjs`) to avoid Next build-worker DB lock races, and seeds via `e2e/global-setup.ts` + `scripts/e2e-db.ts`.

---

## Iteration 3 — finance + XP consistency

### Tests added

- `e2e/18-consistency.spec.ts` (desktop):
  - **Finance consistency** — logs ₹50,000 income and three Food expenses (₹1,200 + ₹800 + ₹500) on
    `/finance/transactions`, sets a ₹2,000 Food budget, then asserts the same income/expense/net
    (₹50,000 / ₹2,500 / ₹47,500) across `/finance` overview, the dashboard Finance section, the
    Analytics Finance tab (`range=month`), and the summed transaction rows. Budget spent equals the
    ₹2,500 category sum and limit ₹2,000 on `/finance/budgets` and `/finance` Budget health.
  - **Gym XP consistency** — finishes a Push workout with one 10 × 40 kg set, asserts the summary
    "XP gained" equals the increase in Gym XP on `/gym/records` and the dashboard Gym card, and that
    the Analytics Gym tab (`range=month`) shows the same `Lv N · Rank` as `/gym/records`.
- `e2e/helpers.ts`: added `resetCurrentMonthFinance()` (clears current-month transactions, budgets
  and recurring rules for exact finance totals).

### Results

Run: `E2E_PORT=4740 npx playwright test e2e/18-consistency.spec.ts --project=desktop --reporter=line`

| Project | Passed | Failed |
| --- | --- | --- |
| setup | 1 | 0 |
| desktop (1280×900) | 2 | 0 |

### App bugs

None found in the finance or gym XP consistency flows covered above — all values matched across
views.

---

## Iteration 4 — goals, streaks, timezone

### Tests added

- `e2e/19-goals-streaks-tz.spec.ts` (desktop):
  - **Tracker sum goal** — creates a count tracker, logs 3 entries (4 + 5 + 6 pages across
    consecutive days), binds a yearly goal to `tracker.<id>.sum`, and asserts the goal shows
    `15 pages / 100 pages` matching the tracker page's `Total in <year>` tile (`15 pages`).
  - **Savings total goal** — resets savings, logs ₹1,200 + ₹800 into a savings goal, binds a goal to
    the built-in `Savings` metric, and asserts `₹2,000 / ₹10,000` matches the savings card's
    `₹2,000 of ₹10,000` on `/finance/savings`.
  - **Learning hours goal** — resets learning sessions, logs a 90-minute study session, asserts
    `/learning` shows `1.5 h this month`, and asserts a month goal bound to `Study hours` (unit `h`)
    shows `1.5 h / 10 h`.
  - **Parent roll-up** — creates a year goal with two quarter sub-goals at 50% and 100%, asserts the
    parent shows `75%`, `Roll-up`, and `Averaged from 2 sub-goals.` (average of 2 child percentages).
  - **Streaks** — creates a daily count tracker, logs 3 consecutive days, and asserts a `3-day`
    streak on `/hobbies` (`3 day streak`), on the tracker page (`Current streak` / `Best streak`
    `3 days` and `3 days in a row.`), and in the Analytics Habits tab streaks table (`Tracker streaks`
    row Current = `3d`, Best = `3d`).
- `src/app/(lifeos)/tasks/page.timezone.test.ts` (Vitest):
  - Sets `process.env.TZ = "America/Los_Angeles"`, fakes system time to `2026-12-21T18:30:00Z`
    (LA local date `2026-12-21`, Kolkata `2026-12-22`), and asserts `todayISO()` returns
    `2026-12-22` while `todayISO("America/Los_Angeles")` returns `2026-12-21`.
  - Invokes the real `/tasks` page server component against a seeded temp DB and asserts only the
    task due `2026-12-22` appears under **Due today** (headed `Tue, 22 Dec 2026`), while the task
    due `2026-12-21` is classified as Overdue.
- `e2e/helpers.ts`: added `resetSavings()`, `resetLearningSessions()` and `getGoalIdByTitle()`.

### Results

Run: `E2E_PORT=4750 npx playwright test e2e/19-goals-streaks-tz.spec.ts --project=desktop --reporter=line`

| Project | Passed | Failed |
| --- | --- | --- |
| setup | 1 | 0 |
| desktop (1280×900) | 5 | 0 |

Unit test: `npx vitest run 'src/app/(lifeos)/tasks/page.timezone.test.ts'` — 1 passed.
`npm run lint` passes. `npx tsc --noEmit` reports only pre-existing errors in
`e2e/18-consistency.spec.ts` (passing a `Page` where a `Locator` is expected); the new files typecheck.

### App bugs

None found in the goals, streaks or timezone flows covered above — metric values, roll-up math and
streaks matched across views, and IST-local date handling behaved correctly under a Los Angeles
process timezone.

---

## Iteration 5 — deletion integrity + concurrency

### Tests added

- `e2e/20-integrity.spec.ts` (desktop, 5 tests):
  - **Tracker deletion with logs + bound goal** — creates a count tracker, logs 7 pages, creates a yearly goal
    bound to `tracker.<id>.sum` (`100 pages`), deletes the tracker from `/hobbies/[id]`, and asserts the
    tracker and its logs are gone while the goal remains. `/goals/[id]` loads with `0 pages / 100 pages` and
    the label `Tracker total`; `/hobbies`, `/goals`, `/learning`, `/finance`, `/finance/budgets`, `/dashboard`,
    all 8 Analytics tabs and the dashboard Gym level/XP render without errors or `NaN`.
  - **Learning field deletion** — creates a field with a book item and a 45-minute session, deletes the field
    from its detail page, and asserts the field, its items and its sessions are all removed and every core page
    plus all Analytics tabs stays healthy.
  - **Finance category deletion** — creates an expense category, logs a ₹300 transaction against it, sets a
    ₹500 budget, deletes the category, and asserts the category and budget are gone while the transaction
    remains with `category_id = NULL` (shown as uncategorized on `/finance/transactions`), and pages stay healthy.
  - **Parent goal deletion** — creates a year goal with two quarter sub-goals (40% and 60%, roll-up 50%), deletes
    the parent, and asserts the parent and both children are gone from `/goals` and the database, with all pages healthy.
  - **XP after deletion** — logs then deletes a tracker log and checks `/gym` + dashboard level/XP; finishes a
    workout, deletes the workout row (sets cascade), and checks `/gym`, `/gym/records`
    (`Lv N · Rank` parses to `N >= 1`), dashboard Gym card and Analytics Gym tab load with finite XP and no `NaN`.
  - Adds a shared `expectAllPagesHealthy`/`expectGymLevelComputes` helper covering `/hobbies`, `/goals`, `/learning`,
    `/finance`, `/finance/budgets`, `/dashboard`, all Analytics tabs (`overview`, `goals`, `habits`, `body`,
    `learning`, `finance`, `gym`, `mood`) and the Gym level/XP display.
- `src/server/services/integrity.concurrency.test.ts` (Vitest, 3 tests against a migrated temp SQLite DB):
  - 10 parallel `createTransaction` calls create 10 distinct rows and `getMonthSummary` reports ₹55.00 expense,
    ₹0 income, `txCount = 10`.
  - 5 parallel `finishWorkout` calls on the same workout result in exactly one `workout.finish` XP event (51 XP)
    and a 51 XP increase in the gym total.
  - 3 parallel `generateDailyQuest(date)` calls return the same quest id and leave exactly one daily quest row.
- `e2e/helpers.ts`: exported `withE2eDb` so specs can assert database state after deletes.

### Deletion behavior (cascade vs reassign)

- **Trackers**: deleting a tracker cascades its `tracker_logs` (`ON DELETE CASCADE`). Goals bound to it are **not**
  reassigned; the goal row keeps its `metricSource` string `tracker.<deleted-id>.sum`. The resolver then sums zero
  logs and the goal shows `0 / target` under the generic label `Tracker total` (no crash, no stored progress change).
- **Learning fields**: deleting a field cascades `learning_items` and `learning_sessions` (`ON DELETE CASCADE`);
  `learning_notes.field_id` is set null by the schema (notes stay in the feed), matching the UI copy.
- **Finance categories**: deleting a category **reassigns to uncategorized** by setting `transactions.category_id`
  to null (`ON DELETE SET NULL`); `budgets` rows are **cascade-deleted**; recurring rules also set `category_id` null.
- **Parent goals**: deleting a parent goal cascades child goals (`ON DELETE CASCADE`); linked tasks would set
  `goal_id` null (`ON DELETE SET NULL`).
- **Gym workouts**: workout sets cascade with the workout; existing XP events are not removed, so level/XP
  remains finite and at least level 1.

### Results

Run: `E2E_PORT=4760 npx playwright test e2e/20-integrity.spec.ts --project=desktop --reporter=line`

| Project | Passed | Failed |
| --- | --- | --- |
| setup | 1 | 0 |
| desktop (1280×900) | 5 | 0 |

Unit tests: `npx vitest run src/server/services/integrity.concurrency.test.ts` — 3 passed.
`npx tsc --noEmit` passes.

### App bugs

None found. All delete paths kept every listed page healthy, cascades/set-null matched the schema and UI copy,
and concurrent transactions, duplicate workout finishes and duplicate quest generation produced the expected
single-effect results.

---

## Iteration 6 — orphaned metric sources + full regression

### Fix: deleted metric source warning

- `resolveMetric()` in `src/server/services/goals.ts` now returns `{ value, missing }` and checks that
  tracker-backed sources still exist; unknown or deleted sources resolve as `missing: true` while
  `resolveMetricValue()` keeps returning the underlying value for existing sources.
- `GoalProgress` carries `sourceMissing`. Metric goals with a deleted tracker compute `pct = 0` and
  `value = null` and continue to render `0 <unit> / target` on `/goals/[id]`; dashboard and Analytics
  treat them as 0% and stay healthy.
- Goal rows (`/goals`, `/goals/week`, sub-goal trees) and the goal detail page show the muted warning
  **"Source deleted. Choose a new source"** with a **Choose source** button that opens the goal edit
  sheet with the "Track automatically from" field focused and the deleted source selected as a
  placeholder option.
- New unit test in `src/server/services/goals.metrics.test.ts` ("flags a deleted tracker metric source
  as missing while computing zero progress") covers the before/after resolution and progress map.
- Extended the tracker-deletion test in `e2e/20-integrity.spec.ts` to assert the warning on both the
  goal row and goal detail, plus opening the edit sheet with the metric field focused. Also fixed a
  pre-existing `prefer-const` lint error in the learning-field test in the same file.

Run: `E2E_PORT=4770 npm run test:e2e` (full suite, all projects), repeated twice.

| Project | Run 1 Passed | Run 1 Failed | Run 1 Skipped | Run 2 Passed | Run 2 Failed | Run 2 Skipped | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| setup | 1 | 0 | 0 | 1 | 0 | 0 | 1 |
| desktop (1280×900) | 56 | 0 | 0 | 56 | 0 | 0 | 56 |
| mobile (Pixel 7, 412×915 touch) | 21 | 0 | 2 | 21 | 0 | 2 | 23 |
| **E2E total** | **78** | **0** | **2** | **78** | **0** | **2** | **80** |

The 2 mobile skips are the pre-existing platform shortcuts and first-run gym awakening cases marked
skip on mobile.

`npm test`: **19 files, 132 tests — 132 passed** (run once, no failures).
`npx tsc --noEmit`, `npm run lint` and `npm run build` all pass.

### Flaky tests

None. Both full E2E runs produced identical results with zero failures; no test stabilisation was
needed beyond the lint cleanup above.

### Bugs fixed / remaining

- **Fixed:** metric goals bound to a deleted tracker silently showed 0% with no warning or way to
  repoint them; they now flag the missing source and offer the edit sheet on the metric field.
- **Remaining:** none found in this regression run.
