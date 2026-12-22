# Hunter System

The Hunter System is the game-styled gym UI served under `/gym/*` by the route group
`src/app/(hunter)/`. It has its own dark, square-cornered visual language defined in
`hunter.css` and documented in the "Hunter System theme" section of `DESIGN.md`. All
names, ranks, titles and achievements are original — do not add borrowed names from
existing anime/manhwa properties.

## Architecture

- `src/app/(hunter)/layout.tsx` — dark shell, Orbitron variable, `SystemProvider`, penalty
  state and the daily notification trigger.
- `src/app/(hunter)/gym/page.tsx` — Status window: identity, level/rank, HP (streak), MP
  (weekly volume), fatigue, attributes, active quest summary, recent workouts.
- `src/app/(hunter)/gym/quest/page.tsx` — Daily Quest board, weekly dungeons and the
  daily template editor.
- `src/app/(hunter)/gym/log/page.tsx` — Workout logger, active session, rest timer,
  set history and session summary.
- `src/app/(hunter)/gym/records/page.tsx` — Hunter Archive, charts, best lifts, workout
  history, titles and achievements.
- `hunter.css` — all Hunter tokens, panel/brackets, motion, scanlines and reduced-motion
  and low-power fallbacks. Life OS uses Tailwind tokens instead.

## Primitives

Keep new UI on these primitives instead of re-implementing panel, button or stat chrome.

- `SystemPanel` (`system-panel.tsx`) — the single System window. Variants are `default`
  (cyan), `gold` and `danger`; `pulse` only animates the danger variant; `shimmer` adds
  the gold clear sweep. Pass `eyebrow`, `title`, `headerRight` for the shared panel
  header. Corner brackets, scanline, padding and container queries come from `.hp-panel`.
- `StatChip` (`stat-chip.tsx`) — the single label/value stat tile (`size="sm" | "md"`,
  left or centered). Used for archive totals, active workout stats, summary tiles and
  stat gains.
- `StatusTag` (`status-tag.tsx`) — the shared Active / Cleared / Failed tag used by the
  quest board and workout logger.
- Buttons — one button style set: `.hp-btn` with `hp-btn-gold`, `hp-btn-danger`,
  `hp-btn-ghost`, `hp-btn-sm`, `hp-btn-icon` (44px square) and `aria-pressed` /
  `aria-expanded` states. Use `!px-0` / `!w-*` when a Tailwind utility must override the
  unlayered `.hp-btn` rules.
- `XPBar`, `RankBadge`, `CountUp`, `TitlePicker`, `HunterNameEditor`, `StatAllocator`,
  `WorkoutHistory`, `records-charts.tsx` — shared data display pieces.
- Overlays — `AwakeningOverlay` (first-run registration), `LevelUpOverlay`,
  `RankUpOverlay`, `QuestClearOverlay` (inside `quest-board.tsx`) and
  `SystemNotificationHost` (queued toasts in `system-notification.tsx`).
- `system-provider.tsx` — `useHunterSystem()` exposes `notify`, sound/haptics toggles,
  `haptic` and `vibrate`; `DailyWelcome` and `NotificationTrigger` drive daily sync
  messages once per localStorage key.
- `notices.ts` / `format.ts` — quest labels, notice definitions and number/unit
  formatting (Indian grouping via `Intl.NumberFormat("en-IN")`).

### Copy voice

System messages are terse, bracketed sentences: `[You have completed the Daily Quest.]`,
`[WARNING: Failing the Daily Quest will result in a penalty.]`. Notifications carry a
short title (`System`, `Quest Cleared`, `Personal Record`, …) plus the bracketed message.
Headings are uppercased by type (`.hunter-display`), not by writing ALL CAPS in source.
Everyday helper copy stays plain sentence case.

## States covered

Screenshot and verify every state at 390px and 1280px (no horizontal overflow at 360px):

- **Brand-new Hunter + awakening** — fresh database, no name, zero XP:
  intro → name registration → registered → Status window. `AwakeningOverlay` runs once
  per browser (`hunter-awakened:v1`) and daily welcome toasts are silent for new players.
- **Active quest** — default daily quest from the template, auto-filled by logged sets
  plus manual `− / +10 / +25 / ⋯` controls and an info tooltip.
- **Cleared quest** — all objectives complete; gold panel, rewards and shimmer.
- **Penalty Zone** — previous day's failed Daily Quest: red root vignette via
  `data-penalty="true"`, danger panel, pulsing border and XP debt.
- **Active workout** — gold Active Workout panel, live timer, exercise library (search
  and muscle filters), set stepper, rest timer ring, logged sets and sticky Finish bar.
- **Workout summary** — XP breakdown, stat gains, PRs, quest/dungeon/achievement lines,
  plus Level Up / Rank Up overlays when the session crosses a threshold.
- **Level up / Rank up / Quest cleared overlays** — see preview params below.
- **Records** — archive totals, 12-week weekly XP chart (ISO weeks, gold ◆ = level up),
  muscle load chart, best lifts, grouped workout history, titles (with active state) and
  locked/unlocked achievements; also their empty states on a fresh player.
- **Dungeons** — active and cleared weekly dungeon cards in the quest board.
- **Loading** — `HunterLoading` skeletons in each route's `loading.tsx`.

## Dev preview params

Available only when `NODE_ENV !== "production"` (`dev-preview.tsx`). Append to any
Hunter route and dismiss with click/Esc/Enter (which also clears the param):

| Param                 | Shows                                                                  |
| --------------------- | ---------------------------------------------------------------------- |
| `?preview=levelup`    | Level Up overlay (Level 27, rank C, STR +2 / END +1 / AGI +1 / VIT +1) |
| `?preview=rankup`     | Rank Up overlay (C → B, Level 35)                                      |
| `?preview=questclear` | Quest Cleared overlay (+150 XP)                                        |
| `?preview=penalty`    | Penalty Zone root tint and banner with 50 XP debt                      |

Example: `http://localhost:4583/gym?preview=levelup`.

## Final state (UI iteration 10)

- **XP chart:** the Records chart shows XP per ISO week for the last 12 weeks
  (`aggregateXpByWeek` in `xp-daily.ts`, unit-tested). Each bar is one Monday–Sunday
  week; axis labels are `W48`-style, level-up diamonds mark weeks where the level rose,
  and the tooltip reads `Week 51 · +1,240 XP · 3 sessions` plus the level.
- **Identity copy:** the Status job is **Player** everywhere. "Hunter" is reserved for
  the system/product name (`Hunter System`, `Hunter Archive`) and for the daily greeting
  fallback when the player has not set a name; a saved name is used in the greeting.
- **Visual QA:** every state (awakening, active/cleared/penalty quest, active workout,
  summary, level-up, rank-up, records, titles, dungeons) was checked at 360, 390, 768 and
  1280px with no horizontal overflow. The tablet header fits both sound/haptics controls.
- **Polish floor:** no text below 11px anywhere in Hunter UI (including chart labels),
  small-caps labels share 0.14em tracking, numeric values use tabular figures and align
  right in columns, and quest `− / +10 / +25 / ⋯` controls are 40px-high full-width tap
  targets on mobile (`≤640px`, wrapped to a second row under the objective).
- **Accessibility:** axe serious/critical violations = 0 on `/gym`, `/gym/quest`,
  `/gym/log` and `/gym/records` at 390 and 1280px.

## XP rules

The shared engine lives in `src/server/gamification/` (`curve.ts`, `award.ts`,
`quests.ts`, `stats.ts`, `achievements.ts`).

- **Level curve:** XP to go from level `n` to `n + 1` is `round(100 × n^1.5)`.
  Level 1 → 2 needs 100 XP, level 2 → 3 needs 283 XP, and so on.
- **Ranks by level:** E 1–9, D 10–19, C 20–34, B 35–49, A 50–69, S 70+.
  Rank titles are Initiate, Awakened, Ranger, Vanguard, Duskblade, Ascendant.
- **Gym awards** (`XP_RULES`):

  | Event                  | XP                                                    |
  | ---------------------- | ----------------------------------------------------- |
  | Workout finished       | `50 + minutes + min(150, round(volumeKg / 1000) × 5)` |
  | New personal record    | 100 (per metric)                                      |
  | Daily Quest cleared    | 150                                                   |
  | Weekly Dungeon cleared | 500                                                   |
  | Daily Quest failed     | −100 (penalty debt)                                   |

  Awards are idempotent per `(module, sourceId, reason)`. Any positive gym award with a
  7+ day streak is multiplied by `1.2`.

- **Daily Quest scaling:** the template stores Rank E base targets; each day targets are
  scaled by rank — E ×1, D ×1.15, C ×1.3, B ×1.5, A ×1.75, S ×2 — then snapped to
  sensible unit increments (5 reps, 0.5 km/min, 5 sec).
- **Strength & stats:** training load per set is `reps × kg` (or `reps × 10` for
  bodyweight) plus `distanceKm × 120` plus `durationSec × 1.5`; derived stats start at 5
  and grow by `round(sqrt(load / 8))`. Ability points earned equal `floor(level)` and are
  allocated in the Status window.
- **Streak:** clearing the Daily Quest protects the streak; missing a day resets it and
  triggers the Penalty Zone until today's quest is cleared.
