# Planvel E2E suite — testing iteration 1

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
