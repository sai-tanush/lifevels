# Lifevels landing v2: brand and motion plan

## Idea
**Life + levels.** A year is 365 squares. Lifevels is where each square gets filled. The planner (calm, paper) and the Hunter gym (dark, blue, ranked) are two sides of the same year.

Line: **"One year. Every day a level."** Sub: "Plan goals, habits, money and training in one calm place, and level up as you go."

## Brand
- **Mark:** three ascending squares stepping up and right (a level stair), drawn on a 24px grid in `currentColor`. It replaces `BrandMark` in `src/components/lifeos/brand.tsx`, so the whole app gets the same mark. Wordmark: "lifevels", lowercase, Bricolage Grotesque 700, tracking -0.03em.
- **Faces:** display is Bricolage Grotesque (next/font/google, weights 600 and 800, marketing only); body stays Inter.
- **Colour:** DESIGN.md tokens only. Paper is `--bg`, ink is `--text`, the single signal is `--accent`. Hunter sections use the existing Hunter tokens (`--hunter-accent` #3FA9FF on a near-black ground). No gradients and no glows except the one Hunter rank glow that DESIGN.md already allows.
- **Voice:** plain, specific and second person. No "supercharge", "unlock" or "seamless".

## User journey (unchanged wiring)
Visitor → `/` → hero CTA (signup when open, otherwise `#waitlist`) → `/signup` → verify → `/welcome` → `/dashboard`. Signed-in visitors to `/` are redirected to `/dashboard`. All existing `data-testid`, ids (`#features #how-it-works #screenshots #trust #faq #waitlist`), the `WaitlistForm` and the routes stay.

## Page (one idea per screen)
1. **Hero: the Year Sheet.** Left: the headline, one sentence and the CTAs. Right: a 53×7 grid of 365 squares for 2027. On load the squares fill in, staggered column by column, in the area colours (a deterministic seeded pattern, clearly decorative and `aria-hidden`). The 1 Jan square carries the accent ring and the caption "Starts 1 Jan 2027" (a real launch fact). The pointer hover lifts squares. Under reduced motion the grid is shown already filled.
2. **Day → Week → Year (`#how-it-works`).** A sticky scroll scene. One day card (top three, habits ticked, ₹ spent) zooms out into a week strip, then the year grid. Three captions swap as you scroll. Framer Motion `useScroll` with transform and opacity only.
3. **Modules (`#features`).** An editorial index rather than a card grid: a numbered list (01 to 06) of rows separated by hairlines. Hovering or focusing a row swaps the real screenshot shown beside it (`public/landing/*.png`). On mobile the screenshot sits inline under its row.
4. **The Gate (Hunter).** On scroll into this section, the page ground flips from paper to the Hunter near-black (a clip-path reveal). An E→D→C→B→A→S rank ladder climbs, with an XP bar that fills once. Copy: workouts, sets, PRs, daily quests and Strava runs become XP. This is the only loud moment.
5. **Agent, on your terms.** A small scripted chat: "Log 2 km walk and ₹240 lunch" → two pending action chips with Confirm, Edit and Reject. Money always asks. It types once when in view.
6. **Trust (`#trust`).** Plain rows: export everything, delete everything, your data is yours, INR first. Keep the existing copy facts.
7. **FAQ (`#faq`)**, unchanged content, restyled.
8. **Final CTA (`#waitlist`)** with a Hairline isometric "level stair" figure that answers the pointer (the hairline-create skill), plus the waitlist form or the signup CTA.
9. **Footer:** the wordmark mast, privacy and terms links, contact.

## Motion rules
Transform and opacity only, with `prefers-reduced-motion` fallbacks. Content stays visible without JS (initial state is final in SSR markup; animation enhances). There is one signature motion per screen. No `transition: all`.

## Skills
hallmark (floor, sloplint), unslop (final copy and craft pass), hairline-create (CTA figure). astryx: the project is not on Astryx, so per its own rule we keep the current stack. 21st: not signed in, so not used.

## Lanes
- **A (page):** `src/app/(marketing)/page.tsx`, the marketing layout, new `src/components/marketing/*` sections, the display font, CSS.
- **B (brand):** the new `BrandMark` and wordmark, favicon/icon (`src/app/icon.svg`), the OG image restyle, and the Hairline figure as `src/components/marketing/level-stair.tsx`.
