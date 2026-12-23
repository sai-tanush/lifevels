# Live voice-to-data journey report

`e2e-live/agent-voice-journey.spec.ts` (run with `npm run agent:journey`, config
`playwright.live.config.ts`) drives the whole journey with the real on-device Whisper
model and a real local Ollama model:

1. Chromium (Playwright, persistent profile `data/stt-live-cache/profile`) opens the
   Ask Planvell panel with `--use-file-for-fake-audio-capture=<fixture>.wav%noloop`.
2. The panel mic records the fixture, Whisper Base transcribes on-device, and the
   transcript lands in the composer (no auto-send).
3. The transcript is sent to the real `qwen2.5:7b-instruct` through Ollama at
   `http://localhost:11434/v1` (`AGENT_ALLOW_PRIVATE_BASE_URL=1`, isolated database
   `data/e2e-live.db`, never `data/planner.db`).
4. When the agent asks (`ask_user`), the test checks the rendered quick-reply chips,
   taps one, and waits for the resulting proposal.
5. The test asserts the proposal card (tool, amount, account, date), taps Confirm,
   checks the rows in SQLite (task with due date, transaction in paise, habit log) and
   the applied `agent_actions` audit row. The Netflix case also clicks Undo and checks
   the transaction is removed and the audit row is `undone`.
6. Tests skip with a clear message if Ollama is unreachable, the model is not installed,
   or the Whisper model host cannot be reached for the one-time model download.

Database before each fixture: accounts `HDFC Savings` (savings) and `ICICI Credit Card`
(credit_card), the default categories, and a `Gym` duration habit (minutes). The
fixtures in `e2e/fixtures/voice/` were generated with macOS `say -v Rishi` and
`afconvert` (16 kHz mono Int16 WAV): `journey-lunch-task.wav`, `journey-netflix.wav`,
`journey-gym.wav`, `journey-dinner-ambiguous.wav`.

## Recorded runs

Run on 2026-12-23/24 (Asia/Kolkata) with `qwen2.5:7b-instruct` and Whisper Base,
`language=en`, `voice.auto_send=false`. Three full runs:

| Run | Passed | Failed | Failed fixture(s) |
|---|---|---|---|
| 1 | 3 / 4 | 1 | Netflix (ASR heard "8,200" for "twelve hundred") |
| 2 | 3 / 4 | 1 | Netflix (same ASR mishearing) |
| 3 | 2 / 4 | 2 | Netflix (same ASR mishearing), Gym (ASR heard "jump" for "gym") |
| **Total** | **8 / 12** | **4** | All 4 failures are ASR transcript mismatches before the LLM was called |

Per fixture pass counts: lunch-task-dentist 3/3, dinner-ambiguous-account 3/3,
gym-forty-minutes 2/3, netflix-credit-card 0/3.

An earlier exploratory run (same build, before these three recorded runs) passed all
four fixtures, including Netflix with the transcript `paid 1200 for Netflix on
microdit card.` and the Undo assertions. The three recorded runs below reproduce the
ASR variance instead of hiding it.

## Per-fixture results

### lunch-task-dentist

Phrase: "spent four hundred and fifty rupees on lunch and add a task to call the dentist tomorrow"

| Run | Heard text | Asks and tapped chip | Proposals | Saved rows / audit | Result | Seconds (transcript / total) |
|---|---|---|---|---|---|---|
| 1 | `spend 450 Rs on lunch and add a task to call the dentist tomorrow.` | "Which account would you like to record the expense in?" options HDFC Savings, ICICI Credit Card -> tapped HDFC Savings | Add task: call the dentist; Add expense: ₹450.00 | task due 2026-12-24; expense 45000 paise HDFC Savings Food 2026-12-23; add_task + add_expense applied | pass | 10.7 / 37.5 |
| 2 | `spent 450 Rs on lunch and add a task to call the dentist tomorrow.` | same question -> tapped HDFC Savings | same two proposals | same assertions passed | pass | 10.8 / 33.6 |
| 3 | `spent 450 Rs on lunch and add a task to call the dentist tomorrow.` | same question -> tapped HDFC Savings | same two proposals | same assertions passed | pass | 11.1 / 34.5 |

### netflix-credit-card

Phrase: "paid twelve hundred for netflix on my credit card"

| Run | Heard text | Asks and tapped chip | Proposals | Saved rows / audit | Result | Seconds (transcript / total) |
|---|---|---|---|---|---|---|
| 1 | `8,200 for Netflix on microdit card.` | none | none (test stopped at transcript assertion) | none (not sent) | fail | 8.8 / 8.8 |
| 2 | `8,200 for Netflix on microdit card.` | none | none | none | fail | 8.8 / 8.8 |
| 3 | `8,200 for Netflix on microdit card.` | none | none | none | fail | 8.8 / 8.8 |

Earlier exploratory run: heard `paid 1200 for Netflix on microdit card.`; no ask;
proposal `Add expense: ₹1,200.00` (Money, ICICI Credit Card, Subscriptions, date
2026-12-23); Confirm saved 120000 paise to ICICI Credit Card and an applied audit row;
Undo removed the transaction and left the audit row `undone`.

### gym-forty-minutes

Phrase: "I did gym for forty minutes"

| Run | Heard text | Asks and tapped chip | Proposals | Saved rows / audit | Result | Seconds (transcript / total) |
|---|---|---|---|---|---|---|
| 1 | `I did gym for 40 minutes.` | none | Log habit: Gym | tracker log Gym 40 min on 2026-12-23; log_habit applied | pass | 7.9 / 16.8 |
| 2 | `I did gym for 40 minutes.` | none | Log habit: Gym | same assertions passed | pass | 6.8 / 15.7 |
| 3 | `I did jump for 40 minutes.` | none | none (test stopped at transcript assertion) | none | fail | 7.8 / 7.8 |

### dinner-ambiguous-account

Phrase: "spent three hundred on dinner" (two accounts exist)

| Run | Heard text | Asks and tapped chip | Proposals | Saved rows / audit | Result | Seconds (transcript / total) |
|---|---|---|---|---|---|---|
| 1 | `spend 300 on dinner.` | "Which account did you use for the dinner expense?" options HDFC Savings, ICICI Credit Card -> tapped ICICI Credit Card | Add expense: ₹300.00 | expense 30000 paise ICICI Credit Card Food 2026-12-23; add_expense applied | pass | 6.7 / 23.0 |
| 2 | `spent 300 on dinner.` | same question -> tapped ICICI Credit Card | Add expense: ₹300.00 | same assertions passed | pass | 6.7 / 24.1 |
| 3 | `spent 300 on dinner.` | same question -> tapped ICICI Credit Card | Add expense: ₹300.00 | same assertions passed | pass | 6.8 / 30.2 |

## What failed and why

The recorded failures are **speech recognition errors, not 7B reasoning or plumbing**
and not prompt/guard failures:

- Whisper Base consistently heard "twelve hundred" as `8,200` in the Netflix fixture
  (it also drops the initial "paid" and mishears "credit" as "microdit"). The test
  correctly refuses to send a transcript whose amount does not match the fixture.
  A stronger speech model (Whisper Small/large), a cleaner recording, or typed input
  would fix this. An LLM cannot recover the intended ₹1,200 from `8,200` because the
  transcript itself says a different amount.
- In run 3 Whisper Base heard "gym" as `jump` in the gym fixture (`I did jump for 40
  minutes.`), so the test stopped before the model call. The same stronger ASR options
  apply. In the two passing runs the 7B model correctly chose `log_habit` for `Gym`
  with value 40.

No recorded failure was caused by the 7B model's tool selection, slot filling, chip
handling, confirmation or database write. On every transcript that matched the fixture,
the 7B model: split the two-intent lunch message into a task and an expense, asked for
the account with both account names when ambiguous (both lunch and dinner), kept the
credit-card account, extracted the task due date and the Gym duration, and produced the
expected proposals; Confirm wrote the exact paise and audit rows. Chips worked in every
run: active on the question, inert with the sent option after tapping, and the answer
was passed through the normal send path without saving anything before Confirm.

Timings include browser startup and (in run 1 of the first pass) the one-time Whisper
download; cached transcriptions settle around 7-11 s including model startup and the
fixture's own 2-6 s audio.

## Reproduce

```bash
ollama pull qwen2.5:7b-instruct
npm run agent:journey
```

The config rebuilds and starts the app on `http://127.0.0.1:4772` with
`DATABASE_PATH=./data/e2e-live.db` unless `E2E_LIVE_PORT` is set. Override the model
endpoint with `AGENT_JOURNEY_BASE_URL` / `AGENT_JOURNEY_MODEL`.
