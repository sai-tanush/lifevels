# Landing v3: motion and interaction plan

## Why it feels static today
- Hallmark's motion budget defaults to "one reveal per page, visible by default", so we built to that and most motion is invisible.
- **Hero:** the grid's fill keyframe finishes before you notice it.
- **Day → week → year:** a crossfade, not a transformation.
- **Hunter:** the XP bar plays once, and it is SSR-full.
- **Agent demo:** types once.
- **Modules:** hover swaps the image with no transition.
- **No interaction to play with.** Nothing on the page reacts to the visitor apart from the hairline stair.

You asked for an animated, interactive page, and your words override the skill's restraint. The Hallmark floor still binds:
- transform, opacity and clip only
- a full `prefers-reduced-motion` fallback
- content visible without JS
- no layout shift

## The idea: the page is a playable year
Every section is a small toy built from the real product's mechanic: tick, log, confirm, level up. The year grid is the thread that runs through all of them.

| # | Section | Motion | Interaction |
|---|---|---|---|
| 1 | Hero | The headline lines clip up in an 80ms stagger. The grid then fills day by day, left to right, over about 1.8s, like a year being lived, and the 1 Jan cell pulses once. | Moving the pointer near the grid lifts the closest cells with a magnetic falloff. Hovering a cell shows "Tue 12 Jan" plus an example entry. Clicking a cell cycles its level (empty → 1 → 2 → 3), so visitors can paint their year. |
| 2 | Day → week → year | A real morph, scrubbed by scroll: the day card shrinks into the Tue cell of the week strip, then the week strip folds into its column of the year grid (shared-element `layoutId` / FLIP). A 2px accent progress spine runs down the left edge. | Scrolling back reverses it. On mobile it is a horizontal swipe through the three states. |
| 3 | Modules | The screenshot swaps with a clip-wipe and a 2% scale settle. Long screenshots pan slowly. | It auto-advances every 5s, with a thin progress line on the active row that pauses on hover or focus. Arrow keys move between rows. |
| 4 | Hunter | The rank letters rise in a stagger, and the XP number counts up. | A "Log a set" button adds XP and the bar fills. When it crosses a threshold, the next rank step lifts, flips to accent, and "Rank D" is announced politely, so a visitor can reach S in about 12 clicks. A reset link restores the start. |
| 5 | Agent | Typing plays when the section scrolls into view. The action chips slide in one after the other. | Confirm collapses the chip into "Logged" with a check draw and adds a mini toast. Reject strikes it through. Edit opens the inline value. "Replay" restarts it. |
| 6 | Trust | Each hairline draws in (scaleX) as its row enters. | Nothing. This section stays calm on purpose. |
| 7 | FAQ | Answers open with `grid-template-rows` 0fr → 1fr plus a fade, and the plus icon rotates to ×. | Only one answer is open at a time. |
| 8 | Final CTA | The stair figure idles. | Typing in the email field moves the climber up a step per valid character group, and on waitlist success the climber reaches S. The form dispatches a `waitlist:success` DOM event and the figure listens for it. |
| 9 | Global | Section heads clip-wipe once on entry. Buttons press to scale 0.98. Link underlines draw in. The theme toggle uses a circular View Transition reveal from the button. | Nothing beyond the above. |

## Guardrails
- framer-motion (already installed), CSS scroll-driven animations with a JS fallback, and the View Transitions API with a feature check.
- Every toy is an isolated client island, loaded lazily below the fold, and paused by IntersectionObserver when off-screen.
- Reduced motion shows the final states, with no auto-advance and no scrub. The toys stay clickable but change state instantly.
- **Performance:**
  - The landing JS added stays under 40KB gzipped.
  - Lighthouse performance stays at 90 or above on mobile.
  - CLS stays at 0.
  - No scroll listeners: only `useScroll` and the timelines.
- Example data is labelled as example and stays deterministic. No invented metrics.
- **E2E tests:**
  - each toy works with both mouse and keyboard
  - reduced-motion snapshots
  - no horizontal overflow at 360px

## Skills
- **hallmark:** `scroll-choreography.md` (pinned chapter, spine), `microinteractions.md` (control states, toys), and sloplint after each lane.
- **hairline:** the CTA stair gains an external `set(rank)` driven by the form.
- **unslop:** the final pass, which also cuts any motion that is not earned.
- **21st.dev:** could seed component patterns once you approve the CLI sign-in. It is optional.
- **Astryx:** not used, because the project is not built on it.

## Lanes (DeepSeek v4.1 Flash, in parallel, disjoint files)
- **A (scroll):** `year-sheet.tsx` (hero load and pointer toy), `day-week-year.tsx` (morph and spine), marketing.css.
- **B (toys):** `module-index.tsx`, `hunter-gate.tsx`, `agent-demo.tsx`.
- **C (chrome):** `page.tsx` (heads, trust, FAQ), `layout.tsx` (theme view transition, buttons), `level-stair*.tsx`, and the `waitlist:success` event in `waitlist-form.tsx`.

Then I review in the Orca browser (motion GIFs plus reduced-motion screenshots), send fix rounds back to the same workers until it holds up, and update PR #48.
