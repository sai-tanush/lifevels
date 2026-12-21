# Planvel UI report: 10 design iterations

Two visual systems:
- **Life OS** (everything except the gym): calm, Notion-like pages for daily use on phone and laptop.
- **Hunter System** (`/gym`): an original game-"System" interface inspired by leveling anime/manhwa. No copyrighted names, logos or art; a repo-wide scan in iteration 8 confirmed none.

Method for every iteration: screenshot every route at 390px and 1280px in light and dark on a full year of demo data → senior-design review → ranked punch list → parallel implementation tracks (planning pages, data pages, Hunter) → merge → re-screenshot. From iteration 5 an axe-core accessibility scan ran on every route.

## Iterations

| # | Theme | Life OS highlights | Hunter System highlights |
|---|---|---|---|
| 1 | Structure | Rebrand to **Planvel**; Notion-style page icons and headers; single-row scrollable tabs; daily quick-add row and mood pills; calendar heat cells; 4-up dashboard stat strip; native mobile bottom bar; weekly roll-ups for noisy charts; radar labels fixed | Iconic **STATUS window** (big glowing level, red HP / blue MP bars, 2×2 STR/AGI/VIT/END, gold ability points); bracketed **"[Daily Quest has arrived.]"** window with GOALS list and penalty WARNING; hexagon rank chip; System toast |
| 2 | Space and copy | 2-column dashboard on wide screens; every description rewritten to ≤ 8 words; calmer calendar ramp; task priority rings and "Completed (n)"; sticky compact analytics header; **weekly-target streak bug fixed** (badminton showed "1 day" with 192 sessions) | 2-column desktop layouts; one-line quest objectives; XP-per-day chart with level-up diamonds; history grouped by week |
| 3 | Components | Container-query layouts (the sidebar takes 240px); tab-fade clipping fixed; **loading skeletons on every route**; goal rows aligned; 2-column analytics | **Achievements now unlock** from existing history; title ladder (Initiate → Sovereign) you can pick; dungeon "gate" windows |
| 4 | Mobile ergonomics | Content before forms: creation moved into bottom sheets; swipe actions on tasks; Inter type features; page motion; iOS-style settings; **onboarding checklist** | Once-a-day "[Welcome back, Player.]" intro; level first on mobile; active-workout screen with rest-timer ring and sticky FINISH; rank-up overlay |
| 5 | Accessibility and speed | axe serious/critical **24 → 0**; keyboard shortcuts (`g d`, `g f`, `?` …); filter chips; inline-editable budgets; chart screen-reader summaries; **analytics first-load JS 314 kB → 143 kB** | XP double-bar bug root-caused (per-day aggregation) with a unit test; compact templates; axe pass |
| 6 | First-day journey | Walked an empty database as a new user: plain-language metric binding ("Progress = gym sessions in 2027 ÷ 200"); intentional empty states; "Show more" on long lists | One-time "[You have been chosen as a Player.]" awakening; rank-E quests scaled down to an achievable 20/20/20/1 km |
| 7 | Native-app feel | iOS splash screens, safe areas, standalone mode; "Install Planvel"; optimistic updates; prefetching and view transitions; unified toasts; savings page decluttered; ₹ grouping as you type, `120+80` math | 60fps on mobile (cheaper glows, paused ambience); synthesized System sounds; haptics; dark status bar on `/gym` |
| 8 | Consolidation | One toast, sheet, stat tile, empty state and progress bar app-wide; tokens only; DESIGN.md rewritten as the final guide | Every state QA'd via preview modes; original-IP scan clean; unified System voice; component README |
| 9 | Tablet and clarity | First 768px tablet pass; "Overall level" vs "Gym level" labels; mobile chart showing both income and expense; tab scroll-snap; heatmap opens at the latest month | — |
| 10 | Final QA | 31 routes × 2 widths × 2 themes; 12 visible flaws fixed; mobile dashboard answers "what do I do today?" first; shared ₹, date and % formatters everywhere | 12-week XP chart; "Player" everywhere; text ≥ 11px; 40px tap targets; 768px header fix |

## Final quality bar

| Check | Result |
|---|---|
| Routes reviewed | 35 (31 Life OS + 4 Hunter), 360 / 390 / 768 / 1280 / 1600px |
| Horizontal overflow on mobile | 0 routes |
| axe serious/critical violations | 0 (light + dark) |
| Console errors (route sweep, desktop + mobile, light + dark) | 0 |
| Heaviest page response time with 3 years of data | ~118 ms (`/gym/records`) |

## Before / after

Contact sheets: each tile is one route; labels show theme, width and path. "Before" is the iteration 1 baseline; "after" is the final build.

| Area | Before | After |
|---|---|---|
| Planning, mobile | ![](screenshots/before/core-mob_0.jpg) | ![](screenshots/after/core-mob_0.jpg) |
| Planning, desktop | ![](screenshots/before/core-desk_0.jpg) | ![](screenshots/after/core-desk_0.jpg) |
| Finance, mobile | ![](screenshots/before/money-mob_0.jpg) | ![](screenshots/after/money-mob_0.jpg) |
| Analytics, desktop | ![](screenshots/before/analytics-desk_0.jpg) | ![](screenshots/after/analytics-desk_0.jpg) |
| Hobbies / body / learning, mobile | ![](screenshots/before/life-mob_0.jpg) | ![](screenshots/after/life-mob_0.jpg) |
| Hunter System, desktop | ![](screenshots/before/gym-desk_0.jpg) | ![](screenshots/after/gym-desk_0.jpg) |
| Hunter System, mobile | ![](screenshots/before/gym-mob_0.jpg) | ![](screenshots/after/gym-mob_0.jpg) |

More sheets are in `docs/reports/screenshots/{before,after}/`.

## Known follow-ups

- Next.js 16 upgrade after launch (deliberately deferred; 15.5 is stable).
- Bank statement PDF import / bank integration (future epic).
- More module themes in the Hunter style for other hobbies, if wanted.
