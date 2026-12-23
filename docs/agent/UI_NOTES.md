# Agent UI polish notes (phase 5)

Scope: Ask Planvell panel/sheet, change (proposal) cards, mic button, top-bar badge,
Settings → Agent (model, tokens, MCP, auto-apply, suggestions, recent actions), setup card,
and empty/error/loading states at 375–1440px in light and dark. No Hunter/gym screen was
touched.

## What changed

### Top bar launcher and badge
- The visible "Ask Planvell" label now appears from 1280px (`xl`); below that the launcher
  is an icon + badge with a 44px touch hit area. At 1024, 1280 and 1440 the launcher,
  search, theme toggle and breadcrumb never wrap or overlap with badges `1`, `12` or `99+`.
- Badge text moved from 10px to 11px with tabular numbers and a slightly taller pill.
- Restored the visible space between the label and badge so axe's
  `label-content-name-mismatch` does not fire on the `aria-label` including the count
  ("Ask Planvell, 1 waiting for you").
- Added visible focus rings to the launcher and search button.

### Settings → Agent
- Added `AgentSection` cards in the reviewed order: **Model**, **Waiting for you**,
  **Auto-apply**, **Suggested from your alerts**, **Access tokens & MCP**, **Recent actions**.
- Added an in-page section list: sticky horizontal links on desktop (`lg+`), and a
  collapsible "On this page" disclosure with 44px rows on mobile/tablet.
- Merged token management and MCP setup into one "Access tokens & MCP" section
  (tokens first, then "Connect an MCP client") with the **Create token** action in the
  section header.
- Removed duplicate nested boxes: the auto-apply tool list is a plain divided list with
  44px checkbox rows, money tools show as two locked "Always asks first" rows, and empty
  token/action/suggestion/waiting states use one quiet inset style.
- Made token names, prefixes, scope summaries, endpoint URLs and JSON snippets wrap or
  scroll inside their card. Long token names truncate with a `title`.
- Recent actions switch from the table to a list below `lg+` (fixes the 768px document
  overflow caused by the min-width table plus its `sr-only` header). Mobile action links
  have a 44px row height.
- Section anchors use `agent-section-*` ids so they do not collide with `agent-model`
  inputs (axe/duplicate-id fix).
- The token create sheet groups the ten scopes under one divided surface instead of five
  nested cards, gives each scope row a 44px target, and hides the close control in the
  "Token created" step: Escape, overlay click and Close cannot lose a once-only token
  before you press **I saved it**.
- Wiring: `ResponsiveSheet` accepts `dismissible={false}` (used for the token-once step).

### Ask Planvell panel
- Focus enters the dialog reliably: Radix focuses inside on mount, then the composer
  receives focus after the loading skeleton resolves. Tab stays inside; Escape/Close
  returns focus to the launcher (or the previously focused control).
- The message list is a `role="log"` named "Conversation" instead of a generic
  `aria-live` wrapper, so replies and statuses announce once. Loading keeps `role="status"`
  and errors keep `role="alert"`.
- Added a "Try again" retry button to the panel load-error state.
- Touch targets on mobile: Pause switch is 44×48 (no more 36×40 override) and its
  "Pause" label stays visible at 390px with `title` / `aria-describedby`
  ("Pause: ask before every change"), suggestion
  chips, check-in chips, Stop, Stop response, Clear and Close are all at least 44px high;
  desktop keeps the compact heights.
- The mic button now swaps to a square stop icon while listening (a non-colour cue) in
  addition to `aria-pressed`, the ring/accent fill, the pulsing dot and the "Listening…"
  status. It has a visible focus ring.
- Long user/assistant text and preview lines use `break-words` / `overflow-wrap: anywhere`
  and scroll inside the panel; user bubbles use logical `ms-auto`.
- Copy: user-facing "proposal(s)" became "change(s)" where it referred to a proposed
  change; links point to "Settings → Agent access" to match the page title; setup copy
  dropped the duplicated "bring your own model and key".
- Mobile panel still sets its height from `visualViewport`; tests now also drive a
  visualViewport resize to confirm the composer stays above a keyboard.

### Change cards and edit sheet
- Money cards stay calm but distinguishable: a warm 4% tint, `border-warning/50`, a rupee
  icon + Money badge on a solid `bg-bg` pill (contrast 4.32 → passes AA), and the same
  behaviour in dark mode.
- Card titles/lines wrap long words; buttons stay in a wrapping row with 44px height on
  mobile. Copy changed "Proposed change" fallback to "Change" and expired copy to
  "Ask again to make a new change."
- The edit sheet is titled "Edit change", explains that nothing changes until Confirm on
  the card, and its Cancel / Save changes row is sticky at the bottom.
- `ResponsiveSheet` now tracks `visualViewport` on mobile (max-height 90% of the visual
  viewport and bottom offset above the keyboard) and keeps its actions reachable at
  390×560 in the test. This is a shared primitive, so other sheets get the same keyboard
  safety for free.

### Copy and errors
- Server action validation errors in `src/server/actions/agent.ts` say "change" instead of
  "proposal"; failure/expiry/rejection notes remain plain and specific.
- Action detail page shows human labels for risk (Read / Change / Money) and source
  (Chat / MCP / API) instead of raw `write`/`mcp`; token prefixes and preview lines wrap.
- Status badge labels (`Proposed`, `Applied`, `Rejected`, `Undone`, `Failed`, `Expired`)
  and schema/API wording are unchanged.

## Issues found and fixed in this pass

| Found | Fix |
| --- | --- |
| Settings → Agent overflowed the page at 768px (799 > 768) due to the min-width actions table and its `sr-only` heading. | Show the action list below `lg`; desktop table container is `relative overflow-x-auto` with `min-w-[560px]`. |
| Duplicate `id="agent-model"` and `id="agent-auto-apply"`-style collisions between sections and form inputs. | Section ids are `agent-section-*`; input ids stay `agent-model`, etc. |
| Top-bar launcher was 32×44px at ≤768px and its badge text was 10px. | `min-w-11` launcher; 11px badge with 18px pill. |
| Axe `label-content-name-mismatch` on the launcher when the label and badge were visible. | Keep the literal space between the visible label and badge. |
| Money badge contrast 4.32:1 on its 10% warning tint (light mode). | Badge uses `bg-bg` so contrast passes AA (4.5:1+). |
| Mobile recent-action title links were 39px high. | Links are `min-h-11` inline rows; checked with the rich audit DB. |
| Keyboard-open panel left focus outside the dialog at first; Escape/Close dropped focus to the theme button/body. | Radix focuses inside on mount, composer receives focus after load, `onCloseAutoFocus` restores the launcher/previous element. |
| Pause switch, suggestion chips, listening Stop and Stop response were below 44px on touch widths. | All raised to `min-h-11` below `lg`; desktop heights preserved. |
| Edit sheet actions could sit below a keyboard-height viewport. | Shared `ResponsiveSheet` visualViewport handling + sticky action row; e2e checks 390×560. |
| Mic listening state relied on colour/ring only. | Square stop icon replaces the mic glyph while listening; `aria-pressed` and "Listening…" retained. |

## What I chose not to do

- Did not rename the underlying `AgentProposal*` types, server action names, API fields,
  or URL paths (`/settings/agent/actions/[id]`) — only user-facing copy changed.
- Did not change the `Proposed` status label or backend proposal/expiry messages in
  `src/server/agent/actions.ts`, to avoid drifting from the API/MCP reference docs and
  existing tests.
- Did not add a confirm dialog to **Clear chat**; it only clears conversation history and
  leaves proposals/audit rows, as documented.
- Did not redesign the global settings frame or move Agent into a new route; the page
  still sits under Settings with the existing left settings nav at wide widths.
- Did not introduce new dependencies or change colours/type tokens; all fixes use existing
  DESIGN.md tokens and scale.
- Did not add dark-only variants of unrelated app screens, and did not touch Hunter/gym.

## Review fixes (round 1)

- The route sweep list now includes the two static pages that were missing
  (`/today` and `/finance/alerts`), and `e2e/25-route-sweep.spec.ts` derives its
  expectation from `src/app/(lifeos)/**/page.tsx` (static routes + one concrete URL per
  dynamic route, duplicates and overlaps checked) instead of a hard-coded count; only
  `/settings/agent/actions/[id]` is excluded because it needs a real action id.
- The Pause label stays visible in the 390px panel header, with `title` and
  `aria-describedby` set to "Pause: ask before every change" while the switch keeps its
  "Pause agent" name and 44px target.
- The full desktop suite exposed two pre-existing reload races in `11-finance` and
  `32-screen-time`: both reloaded before their server action POST finished. Those specs
  now wait for the action response before reloading.

## Verification

- `npx tsc --noEmit`, `npm run lint`, `npm test` (97 files / 672 tests), `npm run build`.
- E2E: `37`, `38`, `39`, `40`, `41`, `42`, `43` (`43-agent-ui.spec.ts` is new and uses
  `resetAgentState` in every test; `40` now checks Enter/Shift+Enter and mic
  `aria-pressed`).
- UI audit: `/settings/agent` added to `e2e/route-list.ts`; 0 findings on `/settings/agent`
  at 375/390/768/1024/1280/1440 in light and dark on both the stock demo DB and a rich
  DB with pending/applied/rejected actions and alert suggestions. The panel, edit
  sheet and token dialog were also checked with the audit DOM/axe/tap-target checks at
  390 and 1280 in both themes: 0 findings.
- Screenshots: 36 final-state PNGs (under 150 KB each) in `docs/agent/screenshots/` for
  the main screens and token dialogs at 1280/390 in light and dark; embedded in
  `docs/AGENT.md`.

## Chat redesign

The Ask Planvell panel follows the ChatGPT and Claude layout, in Planvell tokens only.

- **Composer:** one rounded box. The text area grows to about six lines. The mic and send buttons sit inside the box. While the agent works, send becomes Stop. Enter sends, Shift+Enter adds a line, and IME composition is respected. Under the box: "Planvell can make mistakes. Check changes before you confirm."
- **Voice:** while listening, "Listening…" and a Stop control appear inside the box. The browser-speech privacy note shows as a tooltip on the mic while idle, and in the voice consent card for on-device voice.
- **Header:** brand mark and title, one "Chat options" menu (Pause agent, New chat, Agent settings) and Close. A small "Auto-apply on" line shows only when auto-apply is enabled.
- **Empty state:** "How can I help?" with four full-width suggestions.
- **Messages:** your messages are right-aligned bubbles. The assistant's messages are plain text. Cards use one calm style. Money cards add a "Money" tag and a thin amber bar. "N changes waiting" is a slim tray above the composer.

| | Light | Dark |
|---|---|---|
| Empty, desktop | ![](screenshots/redesign/empty-desktop-light.png) | ![](screenshots/redesign/empty-desktop-dark.png) |
| Conversation, mobile | ![](screenshots/redesign/conversation-mobile-light.png) | ![](screenshots/redesign/conversation-mobile-dark.png) |
| Listening, desktop | ![](screenshots/redesign/listening-desktop-light.png) | ![](screenshots/redesign/listening-desktop-dark.png) |
| Options menu, mobile | ![](screenshots/redesign/menu-mobile-light.png) | ![](screenshots/redesign/menu-mobile-dark.png) |
| Setup card, desktop | ![](screenshots/redesign/setup-desktop-light.png) | ![](screenshots/redesign/setup-desktop-dark.png) |

All five states also exist at 390 and 1280 in `screenshots/redesign/`.

## Setting up a model (first run)

Until a model is saved, the panel shows a "Set up a model" card. **Open model settings** closes the panel and opens Settings → Agent access, at the Model form. The Base URL in these screenshots is the local stand-in server used by the test, not a real provider.

1. **Setup card** in the panel.
2. **Agent access → Model**: provider, model, API key (never shown again once saved) and daily call cap.
3. **Filled in**: here OpenAI-compatible with a model name and a key; the key field is masked.
4. **Saved**: the key shows as "•••• 1234" with Remove key, and "Saved." appears.
5. **Test connection**: a green "Connected" confirms the model answers.
6. **Back in the chat**: the panel now shows "How can I help?" and the composer.

| Step | Desktop, light | Mobile, light |
|---|---|---|
| 1 Setup card | ![](screenshots/setup-flow/1-setup-card-desktop-light.png) | ![](screenshots/setup-flow/1-setup-card-mobile-light.png) |
| 2 Model form | ![](screenshots/setup-flow/2-settings-model-desktop-light.png) | ![](screenshots/setup-flow/2-settings-model-mobile-light.png) |
| 3 Filled in | ![](screenshots/setup-flow/3-filled-desktop-light.png) | ![](screenshots/setup-flow/3-filled-mobile-light.png) |
| 4 Saved | ![](screenshots/setup-flow/4-saved-desktop-light.png) | ![](screenshots/setup-flow/4-saved-mobile-light.png) |
| 5 Tested | ![](screenshots/setup-flow/5-tested-desktop-light.png) | ![](screenshots/setup-flow/5-tested-mobile-light.png) |
| 6 Ready | ![](screenshots/setup-flow/6-ready-desktop-light.png) | ![](screenshots/setup-flow/6-ready-mobile-light.png) |

Dark versions of every step are in `screenshots/setup-flow/`.

## Quick-reply chips, assumptions and Updated mark (phase 8)

Built on the redesigned chat panel with theme tokens only (no gradients, no nested
bordered cards). Chips are 44 px tall, wrap at 390 px and use 6 px control radius;
active chips use a border and hover fill, the sent chip keeps its label with a check
and text "Sent" in an accent-tinted state, and answered chips stay in place muted and
disabled. **Other…** focuses the composer, and a compact **Answer by voice** affordance
sits under the chips while voice is enabled. Assumed preview lines show the value plus
a small text **Assumed** tag and an inline **Change** action; the Updated mark sits as a
quiet check + "Updated" line under the card title so the Money/Proposed badges do not
wrap the title.

| State | Desktop, light | Desktop, dark | Mobile, light | Mobile, dark |
|---|---|---|---|---|
| Question with chips | ![](screenshots/chips/question-1280-light.png) | ![](screenshots/chips/question-1280-dark.png) | ![](screenshots/chips/question-390-light.png) | ![](screenshots/chips/question-390-dark.png) |
| Answered / sent state | ![](screenshots/chips/answered-1280-light.png) | ![](screenshots/chips/answered-1280-dark.png) | ![](screenshots/chips/answered-390-light.png) | ![](screenshots/chips/answered-390-dark.png) |
| Assumed line with Change | ![](screenshots/chips/assumed-1280-light.png) | ![](screenshots/chips/assumed-1280-dark.png) | ![](screenshots/chips/assumed-390-light.png) | ![](screenshots/chips/assumed-390-dark.png) |
| Updated mark | ![](screenshots/chips/updated-1280-light.png) | ![](screenshots/chips/updated-1280-dark.png) | ![](screenshots/chips/updated-390-light.png) | ![](screenshots/chips/updated-390-dark.png) |

Visual pass (Orca embedded browser, `orca viewport` at 390x844 mobile and 1280x900,
localStorage theme light/dark, real panel with seeded conversations): all 16 captures
were taken from the running app with `orca screenshot`, then palette-compressed to
under 150 KB each.

Issues found and fixed in this pass:

- **Duplicate cards after `update_proposal`.** The follow-up assistant message links the
  same proposal id as the original message, so the panel rendered the card twice. The
  panel now de-duplicates proposal ids and renders a card only on the first message that
  links it.
- **Updated pill crowded the money card header** at the 440 px panel width and wrapped
  the card title onto two lines. It is now a subtle check + "Updated" line under the
  title; the title stays on one line and the Money/Proposed badges keep their place.
- **Editing an untouched field dropped the assumed mark.** `updateProposalInput`
  recomputed the preview without carrying `assumed`; it now keeps assumptions for
  unchanged fields and clears them when the user edits the assumed field itself.
- The Orca 390 px capture of the first state caught the panel mid slide-in animation;
  re-captured after the 180 ms panel transition with the final opaque panel.

Verification for this pass: `e2e/45-agent-chips.spec.ts` covers the chip interactions,
keyboard roving, persistence after reload, assumption Change focus, Updated expiry,
390 px overflow and axe on the panel at 390/1280 in light and dark. No axe findings
remained on the active-chip or assumed-card states.
