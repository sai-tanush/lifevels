# UI review final

## Round 0: automated audit

Tool: `npm run ui:audit -- --db <path> --out <dir>` (Playwright, `scripts/ui-audit/`).
Each run copies the given database, builds and starts the production server on a free port,
signs in through `POST /api/auth/test-login` as a temporary owner, and audits 44 routes at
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
