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

## Life OS theme (all modules except gym)

**Feel:** Notion. Calm, document-like pages. Content first, chrome nearly invisible.

**Typography**
- UI/body: `Inter` (via next/font), 14px base on desktop, 15px on mobile, line-height 1.5
- Page titles: 30px/600, tracking -0.02em. Section headings: 16px/600. Labels: 12px/500, muted
- Numbers: `font-variant-numeric: tabular-nums` everywhere (tables, stats, money)
- Monospace (`JetBrains Mono`) only for code-ish values

**Color tokens** (CSS variables on `:root`, dark overrides under `.dark`)
| token | light | dark |
|---|---|---|
| --bg | #FFFFFF | #191919 |
| --bg-subtle (sidebar, hover) | #F7F7F5 | #202020 |
| --bg-muted (inputs, chips) | #F1F1EF | #2A2A2A |
| --border | #E9E9E7 | #2F2F2F |
| --text | #37352F | #E6E6E4 |
| --text-muted | #787774 | #9B9B98 |
| --accent (single brand accent) | #2383E2 | #3B95EE |
| --success | #0F7B6C | #4DAB9A |
| --warning | #D9730D | #FFA344 |
| --danger | #E03E3E | #FF6B6B |

Area colors (Notion tag palette, used only as small dots, tags and chart series):
gray, brown, orange, yellow, green, blue, purple, pink, red, at low saturation.

**Layout**
- Desktop: 240px collapsible sidebar (bg-subtle) + content column max-width 960px (analytics 1200px),
  48px top padding, 96px side padding on wide screens
- Mobile (<768px): no sidebar; bottom tab bar (Today, Goals, +, Analytics, More) + FAB for quick add;
  16px gutters; touch targets ≥ 44px; no horizontal scroll ever
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64. Nothing else
- Container queries: The Life OS content wrapper is a Tailwind container (`@container` on `<main>` in the app shell). Layouts that depend on available content width (such as the dashboard's two-column grid and stat row) use container variants like `@3xl:grid-cols-2` / `@2xl:grid-cols-4` instead of viewport breakpoints, so they respond to the space left after the 240px sidebar and padding rather than the window width.
- Radius: 6px controls, 8px popovers/dialogs. No pill-shaped everything
- Borders: 1px --border, used sparingly. Prefer whitespace and dividers over boxes
- Shadows: only on popovers, menus and dialogs (`0 4px 16px rgba(15,15,15,.08)`)

**Components**
- Page header: optional icon, big title, muted one-line description, property rows (Notion-style)
- Lists and tables: hover row bg-subtle, inline edit on click, checkbox circles for tasks
- Progress: thin 6px bars, accent or area color, with numeric label "42 / 200"
- Empty states: one muted line + one primary action. No illustrations
- Motion: 120–180ms ease-out on hover, expand and collapse. No bouncing
- Icons: lucide, 16px, stroke 1.75, muted color

## Charts & analytics
- One library: Recharts (+ custom SVG heatmap). Same look on every chart
- No chart borders or boxes; title (14/600) + one-line takeaway (muted) above each chart
- Gridlines: horizontal only, --border, dashed 3 3. Axis text 11px muted, no axis lines
- Series colors: accent first, then area colors in fixed order. Max 6 series. Use the same color for the same thing everywhere (e.g. "Gym" is always the same color)
- Money axis in ₹ with Indian grouping (₹1,25,000; compact ₹1.2L / ₹3.4Cr)
- Tooltips: bg (popover), 12px, tabular numbers, no default Recharts styling
- Heatmap: GitHub-style 53×7 grid, 5-step single-hue ramp from --bg-muted to the area color, rounded 2px cells, month labels, hover tooltip with date and value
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
