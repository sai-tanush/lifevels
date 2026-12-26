# Landing v3+: premium art direction (adds to landing-motion.md)

The bar is a $20k studio site, closer to Linear or Things than to a template. That bar does not mean more effects. It means one strong idea carried with cinematic restraint and finished to the pixel.

## The idea: "The year assembles"
Lifevels turns scattered days into one shape. The page tells that story in motion. Chaos settles into order, order climbs into levels, and the last frame is the brand mark itself, three squares stepping up.

## Signature moments (one per chapter)
1. **Intro (hero).** The 365 cells start scattered in a soft cloud and spring into the 53×7 grid.
   - Spring: stiffness 170, damping 26, staggered by column, 1.2s total.
   - The headline lines then clip up, and the CTA fades in last.
   - At rest, a slow opacity "breath" wave travels across the grid, driven by the pointer's x position.
   - A real countdown to 1 Jan 2027 (days, hours, minutes; tabular numerals; ticking digits that roll vertically) sits under the CTA. After launch it switches to "Day N of 365".
   - **Nav logo:** the three squares step up once on load.
2. **Chapter numerals.** Each section gets a huge outlined numeral (01 to 06, display face, 1px stroke, `--border`). The numeral scrubs a little against the content as you scroll (parallax, transform only) and fills with `--text` as its section crosses the centre.
3. **Day → week → year** morph, as in landing-motion.md row 2, plus a soft depth blur on outgoing states (opacity only; no filter on large areas).
4. **The gate (Hunter).** On entry, two hairline panels slide apart horizontally (clip-path inset) to reveal the ladder. Inside, the existing calm style stays, and the "Log a set" toy is the payoff. A level-up gives a 300ms scale pop on the step plus a burst of 6 tiny squares (transform only) that settle onto the next step.
5. **Agent:** as in row 5, with keystrokes at a human cadence (40 to 90ms jitter) and a caret blink.
6. **Finale.** The CTA stair climbs, and the footer's giant wordmark letters rise in sequence as the footer enters. The mark at the end of the wordmark draws its three squares.

## Global craft
- **Smooth scroll:** Lenis (about 4KB), off under reduced motion and on touch devices. Anchor links glide to their target with an offset for the sticky header.
- **Easing tokens** in marketing.css, used everywhere:
  - `--ease-out: cubic-bezier(.16,1,.3,1)`
  - `--ease-in-out: cubic-bezier(.65,0,.35,1)`
  - durations of 150, 240, 400 and 700ms
  - springs only for physical things (cells, steps)
- **Magnetic CTA:** the primary buttons drift up to 6px toward the pointer and spring back. Fine pointers only.
- **Tickers:** numbers count up on entry, with tabular numerals so nothing shifts.
- **Banned:** cursor followers, parallax on body text, scroll-jacking, a loading splash, and motion that blocks reading.

## Quality gates (all must pass before we ship)
- **Skills:**
  - hallmark sloplint: 0 FAIL
  - unslop pass
  - Emil skills: `review-animations`, `interrupt-ui` (mash clicks and scroll mid-animation), `break-ui` (long strings, 360px, zoom 200%), `fix-layout-shift` (CLS 0), `animation-performance` (no dropped frames in a Performance trace of the hero and the morph)
- **Lighthouse mobile:** performance 90 or above, accessibility 100.
- **Reduced motion:** a complete static page, with every toy still working instantly.
- **Orca browser review:** GIF recordings of each moment, plus screenshots in light, dark, 390 and 1440.
