# Design System — Year Planner 2027

Every UI change must follow this file. The bar: it should feel like Notion, Linear or Things 3,
**not** an AI-generated template. If unsure, do less: fewer colors, fewer borders, more whitespace.

## Banned (instant "vibe-coded" tells)
- Purple/blue gradients, gradient text, glassmorphism, glowing shadows (outside Hunter mode)
- Emoji spam in headings and buttons (one optional page icon only)
- Every element in a card with a border and shadow; nested cards
- Rounded-3xl blobs, oversized hero sections, "Welcome back! 👋" banners
- Random accent colors per widget; rainbow charts
- Centered marketing layouts inside an app; giant stat numbers with no context
- Placeholder lorem / fake data in production views
- Default shadcn look left untouched (tune radius, spacing, colors to the tokens below)
- Hard-coded hex colors or arbitrary font sizes in Life OS components — use the tokens/scale below

## Life OS theme (all modules except gym)

**Feel:** Notion. Calm, document-like pages. Content first, chrome nearly invisible.

### Color tokens (CSS variables on `:root`, dark overrides under `.dark`)

| token | light | dark | use |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#191919` | page, surfaces, popovers, toasts |
| `--bg-subtle` | `#F7F7F5` | `#202020` | sidebar, hover rows, inset panels |
| `--bg-muted` | `#F1F1EF` | `#2A2A2A` | inputs, chips, active nav, tracks |
| `--border` | `#E9E9E7` | `#2F2F2F` | 1px dividers and control outlines |
| `--chart-grid` | `#E4E4E1` | `#3A3A3A` | dashed chart gridlines |
| `--overlay` | `rgba(0,0,0,.32)` | `rgba(0,0,0,.5)` | sheet/drawer/dialog scrim |
| `--text` | `#37352F` | `#E6E6E4` | primary copy and numbers |
| `--text-muted` | `#6B6A66` | `#9B9B98` | labels, descriptions, axis text |
| `--accent` | `#2383E2` | `#3B95EE` | links, focus, active state, default series |
| `--accent-hover` | `#1B74CC` | `#5AA6F2` | text/link hover |
| `--accent-solid` | `#1B6FC4` | `#3B95EE` | filled primary buttons / FAB |
| `--accent-solid-hover` | `#175FAE` | `#5AA6F2` | filled button hover |
| `--accent-text` | `#1B6FC4` | `#3B95EE` | accent text on `--bg` |
| `--on-accent` | `#FFFFFF` | `#08131F` | text/icons on accent fills |
| `--on-danger` | `#FFFFFF` | `#1A0B0B` | text/icons on danger fills |
| `--success` | `#0F7B6C` | `#4DAB9A` | positive deltas, done states |
| `--warning` | `#A95607` | `#FFA344` | budget warning, caution |
| `--danger` | `#C93434` | `#FF6B6B` | errors, destructive, over-limit |
| `--hunter-accent` | `#3FA9FF` | `#3FA9FF` | Hunter accent dot in the Life OS sidebar |

Area colors (Notion tag palette; small dots, tags and chart series only):
`--area-gray`, `--area-brown`, `--area-orange`, `--area-yellow`, `--area-green`,
`--area-blue`, `--area-purple`, `--area-pink`, `--area-red`.

Chart/entity color mapping lives in exactly one place: `src/components/charts/entity-colors.ts`
(`entityColors`). The same entity uses the same color on every tab.

### Type scale

Use only these sizes (Tailwind arbitrary values matching the scale are fine):

| size | class | role |
|---|---|---|
| 30px / 600 | `text-[30px]` | page title (`PageHeader`), large timer |
| 20px / 600 | `text-[20px]` | stat values (`StatTile`), money input, vision theme |
| 16px / 600 | `text-[16px]` | section titles, sheet/dialog titles |
| 14px / 400–600 | `text-[14px]` | body copy on desktop, row titles, chart headings (600) |
| 13px / 400–500 | `text-[13px]` | tables, dense rows, buttons, controls |
| 12px / 400–500 | `text-[12px]` | labels, captions, axis text, meta |
| 11px / 500 | `text-[11px]` | overlines, keyboard hints, heatmap cells, mobile tab labels |

- UI/body font: `Inter` (via next/font); 14px base desktop, 15px mobile, line-height 1.5
- Numbers: `font-variant-numeric: tabular-nums` everywhere (tables, stats, money, dates)
- Monospace (`JetBrains Mono`) only for code-ish values and keyboard hints
- Page titles: 30/600, tracking -0.02em. Section headings: 16/600.

### Layout & spacing

- Desktop: 240px collapsible sidebar (`bg-subtle`) + content column max-width 960px
  (analytics 1200px, dashboard 1120px, reading 800px), 48px top padding, 96px side padding on wide
  screens. Breadcrumb bar above desktop content.
- Mobile (<768px): no sidebar; bottom tab bar (Today, Goals, +, Analytics, More) + quick-add sheet;
  16px gutters; touch targets ≥ 44px; no horizontal scroll ever (check 360px).
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64. Nothing else.
- Radius tokens: 4px (`rounded-sm` / `rounded-[4px]`) chips and kbd, 6px (`rounded-md`)
  controls, 8px (`rounded-lg`) popovers, sheets and dialogs, 12px (`rounded-xl`) rarely.
- Borders: 1px `--border`, used sparingly. Prefer whitespace and dividers over boxes.
- Shadows: only on popovers, menus, sheets and dialogs (`--shadow-popover`, `--shadow-dialog`).
- Container queries: `<main>` is a Tailwind container (`@container`). Layouts that depend on
  available content width use container variants (`@2xl:grid-cols-4`, `@3xl:grid-cols-2`,
  `@min-[520px]:grid-cols-2`) rather than viewport breakpoints, so they respond to the space left
  after the sidebar and padding. Use viewport `md:` only for chrome (sidebar, tab bar, sheet
  mode switch) and touch target sizing.

### Components (when to use)

All shared Life OS primitives live in `src/components/lifeos/`.

- `Page` — content column wrapper. `width`: `reading` 800 / `default` 960 / `wide` 1200 /
  `dashboard` 1120. Use `wide` for analytics, `reading` for settings/forms/documents.
- `PageHeader` (+ `PropertyRow`) — every page top: optional lucide icon, 30px title, one-line muted
  description, actions right, Notion-style property rows in `meta`.
- `Section` — page section with 16/600 title, 13px muted description and optional right action.
  Use for every top-level content section; don't re-implement headings.
- `StatTile` — any numeric summary: label + value + optional delta (`deltaTone`), hint and sparkline.
  `compact` for tight inline rows. Every stat tile shows context (delta, target or hint).
- `EmptyState` — one muted line + one optional primary action, no illustrations. Use for empty
  lists, boards, settings groups and pages; `ChartEmpty` is the in-chart variant.
- `ProgressBar` — thin 6px bars (`size="thin"` 4px for goal/list rows). Accepts `color` CSS var,
  label/valueLabel ("42 / 200") and accessible `role="progressbar"`. No ad-hoc bars.
- `ResponsiveSheet` — the one creation/edit surface: bottom sheet on mobile (drag handle,
  safe-area padding, max 90dvh), centered dialog on desktop (max 560px). Built on Radix Dialog
  (focus trap, Esc, scroll lock, focus restore). Props: `trigger` (or controlled `open`/`onOpenChange`),
  `title`, optional `description`, optional `leading` (e.g. back button), `className`.
- `ToastProvider` / `useToast` — the one toast system, mounted once in `AppShell`. Call
  `toast.success(message, options)`, `toast.error(...)`, `toast.undo(message, onUndo, options)` or
  `toast.toast({ message, variant, actionLabel, onAction, duration, placement })`.
  Durations: 4s default, 7s for undo/actions. `placement: "raised"` lifts toasts above a fixed
  mobile action bar. Error toasts use `role="alert"`; others `role="status"` in an `aria-live` region.
  Never render a one-off toast.
- `ChartFrame` / `ChartEmpty` / `ChartLegend` — every chart: 14/600 title + 12px muted takeaway,
  no box; legend dots; empty line + action. Use `chart-primitives` (`AXIS_TICK`, `useChartMotion`,
  `TooltipCard`, `summarizePoints`) so every chart looks the same.
- `DataTable` — generic tables: hover row `bg-subtle`, thin dividers, right-aligned tabular numbers,
  secondary columns collapse below `sm`, horizontal scroll contained.
- `ShowMore` — paginated long lists with a count ("Show more · 12 left").
- `ScrollTabs` — single-row horizontally scrollable tabs (active centered, edge fades) for
  tasks/goals mobile navigation.
- `BoardView` — grouped status columns (task board) with counts and row hover.
- `loading-skeleton` (`HeaderSkeleton`, `SectionSkeleton`, `FieldSkeleton`), `Skeleton`,
  `daily-loading-skeleton`, `tab-skeleton` — loading states mirror final layout; never spinners.
- `ThemeMenu`, `SidebarNav`, `AppShell`, `BrandMark`, `KeyboardShortcuts` — shell chrome.
- UI primitives `src/components/ui/`: `Button` (default/secondary/outline/ghost/destructive/link;
  sm/default/lg/icon sizes, 44px mobile targets), `Input`/`Textarea`/`NativeSelect`, `Label`,
  `Badge`, `DropdownMenu`, `Skeleton`.

### Motion

- 120–200ms ease-out on hover, expand, collapse, sheets and overlays. No bouncing.
- Shared keyframes in `globals.css`: `toast-enter`, `menu-surface`, `sheet-panel`,
  `responsive-sheet-content`, `drawer-panel`, `overlay-panel`, `page-enter`, `motion-row`,
  `check-pop`, `skeleton-pulse`, view transitions.
- Charts: 300ms ease-out entry; respect `prefers-reduced-motion` (all motion collapses to ~0ms,
  chart animations disabled via `useChartMotion`).

### Accessibility rules

- Focus rings visible on every interactive element (`:focus-visible` accent outline/ring);
  never remove outlines without a replacement.
- Keyboard: Enter/Esc work in dialogs/sheets (Radix), command palette ⌘K, shortcuts pause while a
  dialog is open; focus is restored on close.
- Touch targets ≥ 44px on mobile (buttons use `h-11 md:h-9`, icon buttons `h-11 w-11 md:h-8 md:w-8`).
- Icon-only buttons need `aria-label`; decorative icons `aria-hidden="true"` with `strokeWidth={1.75}`.
- Charts have `role="img"`, a descriptive `aria-label` and an `sr-only` text summary.
- Errors use `role="alert"`, status updates `role="status"`; toasts announce via `aria-live`.
- Respect `prefers-reduced-motion`; never use color as the only signal (pair with text/icon).

## Charts & analytics
- One library: Recharts (+ custom SVG heatmap/radar). Same look on every chart
- No chart borders or boxes; title (14/600) + one-line takeaway (muted) above each chart
- Gridlines: horizontal only, `--chart-grid`, dashed 3 3. Axis text 11px muted, no axis lines
- Series colors: accent first, then area colors in fixed order. Max 6 series. Same entity = same
  color everywhere via `entityColors`
- Money axis in ₹ with Indian grouping (₹1,25,000; compact ₹1.2L / ₹3.4Cr)
- Tooltips: `bg` (popover), 12px, tabular numbers, no default Recharts styling
- Heatmap: GitHub-style 53×7 grid, 5-step single-hue ramp from `--bg-muted` to the area color,
  rounded 2px cells, month labels, hover tooltip with date and value
- Every stat tile shows context: value + delta vs. previous period + sparkline or target
- Charts must render correctly in dark mode and at 360px width (stack, don't shrink text)

## Hunter System theme (gym only, `/gym/*`)
An original design inspired by the "game system" aesthetic of leveling anime/manhwa.
No copyrighted names, logos, characters or artwork.

- Background: #05070F with a subtle radial navy vignette (#0B1530) and faint 1px grid / scanlines
- Panels: translucent #0A1224 at 85%, 1px border #3FA9FF at 60%, outer glow `0 0 12px rgba(63,169,255,.35)`,
  corner brackets (┌ ┐ └ ┘ drawn with pseudo-elements), square corners
- Text: #DCEBFF; headings uppercase, letter-spacing 0.12em. Font: `Rajdhani` or `Orbitron` (Google) for
  headings, `JetBrains Mono` for numbers and system messages
- Accent: cyan #3FA9FF; XP gold #F5C451; danger/penalty red #FF4D5E; rank colors E gray, D green,
  C blue, B purple, A orange, S gold-red
- System notification: a panel slides and fades in at the top with a "!" badge, text types in at ~30 chars/s,
  soft synth "ding" (toggleable), auto-dismiss or tap
- Level up: full-screen dim, "LEVEL UP" with scale and glow pulse, stat deltas count up, 1.5s
- Penalty Zone: red-tinted variant of the panel with a subtle pulsing red border
- Motion: Framer Motion, crisp (200–300ms), no cartoon bounce
- Must still be fast and readable on mobile; respect `prefers-reduced-motion`

## Quality checklist (every PR)
- [ ] Looks right at 360px, 768px, 1280px, 1600px
- [ ] Light and dark mode both correct
- [ ] Keyboard: focus rings visible, Enter/Esc work in dialogs
- [ ] Loading skeletons (not spinners) and empty states present
- [ ] ₹ formatting with Indian grouping; dates in Asia/Kolkata; week starts Monday
- [ ] No banned patterns from the top of this file
- [ ] No hex colors / off-scale font sizes outside Hunter mode and token definitions
