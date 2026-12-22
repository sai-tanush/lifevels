# UI review final

## Round 0: automated audit

Tool: `npm run ui:audit -- --db <path> --out <dir>` (Playwright, `scripts/ui-audit/`).
Each run copies the given database, builds and starts the production server on a free port,
signs in through `POST /api/auth/test-login` as a temporary owner, and audits 45 routes at
360, 390, 768, 1280 and 1600px in light and dark. For every route it writes full-page
screenshots, `findings.json`, `REPORT.md` and area-named contact sheets.

Datasets:

- **Demo** — `npm run db:seed-demo` creates `data/demo.db` (copied before each run).
- **Empty** — a fresh SQLite file; the server migrates and seeds only the defaults on boot.

### Counts before and after

| Dataset | Findings before | Findings after |
| --- | ---: | ---: |
| Demo | 5,422 | 0 |
| Empty | 4,651 | 0 |

Before, by check (demo / empty):

| Check | Demo | Empty |
| --- | ---: | ---: |
| Tap targets < 44×44px on mobile/tablet | 5,320 | 4,561 |
| Text < 11px | 90 | 60 |
| axe serious/critical | 10 | 30 |
| Horizontal overflow | 2 | 0 |
| Missing alt / labels / truncation / duplicate ids / console / failed requests | 0 | 0 |

After: **0 findings** in both datasets across all checks (overflow, tap targets, tiny text,
missing alt, unlabeled controls, axe serious/critical, console errors, failed requests, HTTP
errors, truncation, duplicate ids).

### What was fixed

- **Touch targets:** shared `Button`, `Input`/`NativeSelect`, `ScrollTabs`, finance/import/
  analytics tabs, sidebar and settings navigation, top bar and sheet close buttons, toast and
  command palette now stay 44px through 768px and become dense from `lg` (1024px). Calendar day
  cells are 44px+ at 360px and 768px (3px grid gap, single column until `lg`). Hunter `.hp-btn-sm`,
  `.goal-step`, `.sys-tab`, title select and name prompt are 44px. Small circular checkboxes keep
  their visual size and rely on their existing expanded hit area; the analytics toggle hit area
  was expanded to match. Inline text actions in Settings → Areas use an expanded hit area.
- **Overflow:** the desktop transactions table is wrapped in an `overflow-x-auto` container.
- **Tiny text:** heatmap weekday labels raised from 10px to 11px.
- **Accessibility:** the optional onboarding checklist rows sit inside a `<ul>`; inline text
  links (`Set a theme`, `Log today's first entry`, etc.) are underlined; accent links use
  `--accent-text` instead of `--accent` so 13px links pass 4.5:1 contrast in light mode.

Final reports and contact sheets are generated into `data/ui-audit/demo` and
`data/ui-audit/empty` (gitignored).

## Round 1: designer punch list

Each item from the design review and its fix:

| # | Issue | Fix |
| --- | --- | --- |
| 1 | Admin setup instructions (env vars, redirect URIs, shell commands) were visible to every user. | Integrations and Notifications now check `getCurrentUser().role`. Members see one calm line ("Not available on this server.") when an integration or push is not set up; Gmail alerts are shown as unavailable for members. Owners see a quiet status row ("Not set up") and a collapsed "How to set this up" `<details>` containing the instructions. Redirect URIs moved into a full-width mono block with `break-all`, a `title` and a copy button. Member-facing error messages no longer print env variable names. |
| 2 | Import page header and inner switcher were out of date; two underline tab bars sat together. | Every import tab uses title "Import" and description "Bring in bank statements, CSVs and fund statements." The inner switcher is ordered Bank statement PDF, Bank CSV, Mutual fund statement and is a scrollable segmented pill control with a ring on the active pill, distinct from the Finance underline nav. e2e headings updated. |
| 3 | Preferences looked like disabled inputs and used a lone checkbox for Hunter System. | "Week starts on" and "Currency" are plain label + value + hint rows. Added a shared `Switch` component (used by Preferences and Notifications), with Hunter System in its own "Modes" group and a hidden input for the existing server action. |
| 4 | Hobbies actions had equal weight and screen-time setup never disappeared. | "New tracker" is the primary action; "Add screen-time trackers" is a quiet ghost button placed after it and stays hidden once YouTube, Instagram and Shorts & Reels all exist. |
| 5 | Copy mixed "Parts (pockets)", "parts" and "pockets". | User-facing copy now says Parts only: section titled "Parts", investment income label "Part", wizard copy "separate Part", and one explanation line on the account detail page ("Parts split an account's money, e.g. money held for friends."). Code identifiers keep `pocket`. |
| 6 | Setup wizard content and footer were pinned to opposite corners of a wide page. | Header, progress bar, step content and Back/Next footer share one centered column (`max-w-[560px]`) with comfortable padding; the footer stays sticky on phones and becomes static on desktop. |
| 7 | Long raw URLs and emails could overflow. | Redirect URIs use a `break-all` mono block with a `title` and copy button; emails in the sidebar footer, account page, delete-account confirmation, wizard header and integration status/senders wrap or truncate with ellipsis and have a `title`. |
| 8 | Dark mode check on the touched controls. | Verified in light and dark at all widths. The shared switch uses a `bg-text-muted` off track, `bg-accent` on track and `bg-bg` knob for clear contrast; the pill control uses `bg-bg-subtle`, a `bg-bg` active pill with `ring-border`; disclosure uses subtler tokens with `text-text`/`text-text-muted`. |

Re-ran `npm run ui:audit` on both the demo and empty data sets at all widths in light and dark:
**0 findings** in both (and the `e2e/37-ui-audit-smoke.spec.ts` guard stays green).

Fresh contact sheets (re-captured after Round 1):

- Both data sets: `data/ui-audit/demo/sheets/` and `data/ui-audit/empty/sheets/`
- Settings: `settings-<theme>-<desktop|mobile>-<n>.jpg`
- Finance (including Import tabs): `finance-<theme>-<desktop|mobile>-<n>.jpg` (Import is in `finance-light-desktop-3.jpg` / `finance-light-mobile-2.jpg` and the matching dark sheets)
- Life (including Hobbies): `life-<theme>-<desktop|mobile>-<n>.jpg`
- Auth & onboarding: `auth-onboarding-<theme>-<desktop|mobile>-1.jpg`


## Round 2: designer punch list + interactive states

### Punch list

| # | Issue | Fix |
| --- | --- | --- |
| 1 | Integration cards had a large empty gap after each disclosure; Notifications had the same loose spacing. | Integrations and Notifications now use a `divide-y divide-border` card list with the standard section padding (`pb-8 md:pb-12`) and no extra `mt-10`/`mt-12` wrappers, so cards read as one list with thin dividers. |
| 2 | Wizard footer sat at the bottom of the viewport on desktop, disconnected from the step content, and Next did not line up with the column edge; Back showed disabled on step 1. | The wizard header, progress bar, content and footer share one centred `max-w-[560px]` column. On `>=768px` the footer sits directly under the content with a top divider and buttons aligned to the column edges; on phones it remains a sticky bottom bar. Back is hidden on step 1. |

### Interactive states audit

`scripts/ui-audit` now has a states mode (`--states`) that drives interactions with the same
production server/login setup and runs the full DOM/axe/console checks (plus focus, dialog-name,
viewport and tour-overlap checks) at 390 and 1280px in light and dark.

Covered states:

- Setup wizard steps 1–7 (fresh user); Skip setup is probed for a confirmation (none exists, so no state); sample-data banner and Start fresh dialog; What's new dialog; delete-account confirmation.
- Guided tours: dashboard, daily, goals, finance, gym first steps, including mobile bottom-nav and target-action overlap checks.
- Command palette, keyboard shortcuts, quick add (task and expense), new goal, new task, new tracker, screen-time log sheet, add account, add part, move money, add investment, add/withdraw/update value, bank statement preview with duplicates + transfer (e2e 33 synthetic PDF), mutual fund CAS preview (e2e 31 synthetic fixture), and the alerts inbox with seeded alert rows.
- Empty states on the empty database: goals, tasks (all views), hobbies, finance (all tabs and import tabs), learning, reviews and every analytics tab.
- Loading skeletons for dashboard, finance and analytics (route navigation held with a request gate while the prefetched loading UI is visible).
- Error states: failed Server Action error toast, 404 page, session-ended login message and the offline page.

Findings found and fixed in this round:

- Tour popovers overlapped the mobile bottom navigation (`bottom: 12px`); moved them above the 64px nav bar on phones and verified the popover never covers an interactive action inside the active target.
- driver.js added `aria-haspopup`/`aria-expanded`/`aria-controls` to non-interactive tour targets (axe critical); stripped them in `onHighlighted`.
- CAS preview `<dl>` had a `<p>` hint as a direct child group element; moved the hint inside `<dd>`.
- Analytics/finance loading skeletons overflowed at 390px; skeleton tab rows now wrap.
- Offline page muted copy contrast was 4.47:1 (#787774) and requested a missing favicon; using `#6b6a66` and linking `/icon.svg` fixes both.

Both the route audit and the states audit now report **0 findings** on the demo and empty data
sets at all configured widths and themes.

Fresh contact sheets after Round 2:

- Full route audit: `data/ui-audit/demo/sheets/` and `data/ui-audit/empty/sheets/` (settings: `settings-<theme>-<desktop|mobile>-<n>.jpg`)
- States audit: `data/ui-audit/states-demo/sheets/` and `data/ui-audit/states-empty/sheets/`
  - `states-wizard-<theme>-<desktop|mobile>-<n>.jpg`
  - `states-tours-<theme>-<desktop|mobile>-<n>.jpg`
  - `states-dialogs-<theme>-<desktop|mobile>-<n>.jpg`
  - `states-empty-<theme>-<desktop|mobile>-<n>.jpg`
  - `states-errors-<theme>-<desktop|mobile>-<n>.jpg`
  - (plus `states-loading-...`)


## Round 3: final punch list and docs

| # | Issue | Fix |
| --- | --- | --- |
| 1 | Empty Analytics tabs stacked several empty sections with meaningless zero-value copy (finance insights, screen time, streaks, badminton, patterns, momentum, etc.). | Each tab now detects whether it has data at all and shows one calm `EmptyState` (icon, one sentence, one action) instead. Tabs with partial data only render section headings/frames that have data. Overview, Finance, Habits & hobbies and Mood were simplified; existing single-block wording for Body, Gym, Learning and Goals is kept. The finance insights section returns nothing unless it has net worth, investments or account spending. |
| 2 | Wizard step 4 (Screen time limits) and step 6 (Turn on Hunter System) used plain checkboxes, inconsistent with the shared switch used in Preferences and Notifications; "Explore with sample data first" looked like body text. | Both options now use the shared `Switch` component. Step 1's sample-data action is a secondary button with a Sparkles icon and the one-line description underneath. e2e selectors updated for the switch. |
| 3 | Phone tour popovers could cut off their footer buttons on shorter screens. | Verified at 360/390 × 640/844 in the states audit. The states check now asserts the whole popover bounding box is inside the viewport and does not overlap the mobile bottom nav; tour popovers sit above the nav and pass at all four phone sizes. |

### Rounds 0–3 summary

| Round | Issues found → fixed | Re-audit |
| --- | --- | --- |
| 0 — automated audit | 5,422 findings on demo (overflow, tap targets, tiny text, axe) and 4,651 on empty → all fixed. | 0 findings on both data sets. |
| 1 — designer punch list | 8 items: owner-only setup disclosures, import pills, preference rows + shared switch, hobbies action weights, Parts copy, centered wizard, long URL/email wrapping, dark-mode checks. | Route audit 0 findings on demo and empty. |
| 2 — punch list + states | 2 spacing/footer items + first interactive-state audit; fixed tour/bottom-nav overlap and ARIA attributes, CAS list semantics, loading skeleton overflow, offline contrast/favicon. | Route audit 0 on 45 routes; states audit 0. |
| 3 — final punch list | 3 items: calm empty Analytics tabs, wizard switches + sample button, phone tour viewport check at 360/390 × 640/844. | Route audit 0 (45 routes × 5 widths × light/dark); states audit 0 (61 demo states / 56 empty states × 390/1280 × light/dark). |

### Audit commands

```bash
npm run db:seed-demo
npm run ui:audit -- --db data/demo.db --out data/ui-audit/demo
: > data/empty.db
npm run ui:audit -- --db data/empty.db --out data/ui-audit/empty
npm run ui:audit -- --states --db data/demo.db --out data/ui-audit/states-demo
npm run ui:audit -- --states --db data/empty.db --out data/ui-audit/states-empty
npm run ui:gallery
E2E_PORT=4911 npx playwright test
```

### Final quality bar

| Check | Result |
| --- | --- |
| Full route audit | 45 routes × 5 widths (360, 390, 768, 1280, 1600) × light/dark → **0 findings** on demo and empty |
| Interactive states audit | 61 demo states / 56 empty states × 390/1280 × light/dark → **0 findings** |
| Unit tests (`npm test`) | 434 passed (65 files) |
| E2E (`E2E_PORT=4911 npx playwright test`) | 135 passed, 3 skipped |
| Lint / typecheck / production build | `npm run lint`, `npx tsc --noEmit`, `npm run build` all pass |
| Screenshot gallery | 92 images (45 pages + 47 features), 6.19 MB, rebuilt from the final build with `npm run ui:gallery` |
