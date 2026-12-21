# Testing iteration 7 — keyboard-only, offline/PWA, Hunter edge flows

## Results

Run: `E2E_PORT=4780 npx playwright test e2e/21-keyboard.spec.ts e2e/22-pwa-offline.spec.ts e2e/23-hunter-edges.spec.ts --reporter=line`
(production build, fresh `data/e2e.db`, port 4780).

| Project | Passed | Failed | Skipped | Total |
| --- | --- | --- | --- | --- |
| setup | 1 | 0 | 0 | 1 |
| desktop (1280×900) | 14 | 0 | 0 | 14 |
| **E2E total** | **15** | **0** | **0** | **15** |

- `npx tsc --noEmit` — pass
- `npm run lint` — pass
- `npm test` (Vitest) — 19 files, 132 tests passed

### New coverage

- `e2e/21-keyboard.spec.ts` (5 tests):
  - Login with keyboard only; asserts visible focus indicators on the password field and Sign in.
  - `⌘K` palette → inline New task created with keyboard only (Enter on option, typing, Enter submit).
  - Tab from the top of `/daily` through the page: add a win (Tab to Win toggle, type, Tab to Add,
    Enter), then keep tabbing to a habit checkbox and toggle with Space; every focused control is
    asserted to have a visible focus outline/ring.
  - Open the New task `ResponsiveSheet` from its trigger, type and submit via keyboard; focus returns
    to the trigger. Reopen and press Esc; sheet closes and focus returns to the trigger.
  - `/finance/transactions`: `n` focuses the amount field, Tab to Note and submit button, Enter saves
    the transaction; focus indicator asserted on each step.
- `e2e/22-pwa-offline.spec.ts` (3 tests):
  - Manifest: `name` Planvell, `display` standalone, `start_url` `/dashboard`, 192×192 and 512×512 `any`
    icons exist and return 200 `image/png` bytes.
  - Service worker registers, activates and controls the page.
  - After a first visit, offline navigation to an uncached page renders `offline.html` (not a browser
    error page); going back online recovers to the real page.
- `e2e/23-hunter-edges.spec.ts` (6 tests):
  - Quest custom increment of 1000 clamps Push-ups at `[20/20]` and persists after reload.
  - Increment then decrement clamps at `[0/20]`; decrement button becomes disabled and stays disabled
    after reload.
  - Finishing a workout with zero sets is blocked with an error and awards no XP.
  - Stat allocation can be driven to 0 available; all four add buttons are disabled with
    "No ability points available". Test restores the original allocations setting.
  - Sound/haptics toggles persist off and back on across reloads.
  - Production build ignores `?preview=levelup` and `?preview=penalty`.

## Bugs

### Fixed

1. **Command palette swallowed Enter inside inline task/win creation** — `Command.Dialog` wraps its
   children in a cmdk root that calls `preventDefault()` on Enter whether or not a command is selected.
   In the inline "New task"/"New win" form, pressing Enter in the title field or on the Add button
   did nothing, so task creation was impossible with keyboard only.
   Fix (`src/components/platform/command-palette.tsx`): the create-mode container stops keydown
   propagation (except Escape, which still closes the dialog) so the form handles its own keys.
2. **Zero-set workout awarded full workout XP** — finishing an empty workout granted 51 XP
   (50 base + 1 minute) via `finishWorkout`. Fix (`src/app/(hunter)/gym/actions.ts`):
   `finishWorkoutAction` checks for at least one set and returns
   `"Add at least one set before finishing."`, leaving the workout active. Lower-level
   `finishWorkout` behaviour and existing unit tests are unchanged.

### Remaining

None found in the covered flows.
