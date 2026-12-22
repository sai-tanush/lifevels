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
