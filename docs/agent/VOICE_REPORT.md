# On-device voice accuracy report

Measured on 2026-12-23 on an Apple M5 with Node 24.11.1 using
`@huggingface/transformers` 4.3.2 (`onnx-community/*` ONNX weights, dtype `q8`, CPU
backend via `onnxruntime-node`) and the committed fixtures in
`e2e/fixtures/voice/`. The harness is `scripts/voice-eval.mjs`; rerun with
`node scripts/voice-eval.mjs --models tiny,base,small,moonshine`.

Fixtures were synthesised with macOS `say` using the Indian English voices Rishi/Tara
(`en_IN`); the Hinglish sentences are spoken in Latin script by the same Indian English
voice. `sox` was not installed on this machine, so the background-noise fixture was
skipped as allowed by the task. The 20-second fixture is assembled at runtime from the
short fixtures with one-second silences (not committed, so every committed fixture is
under 150 KB).

- **Raw WER** is word-level Levenshtein error against the expected phrase after
  lowercasing and stripping punctuation. It counts "450" against "four hundred and
  fifty" as errors.
- **Normalised WER** maps number words and digits to the same form before scoring
  (`four hundred and fifty` → `450`, `forty` → `40`), because the agent playbook's amount
  normaliser reads both forms. That is the fair decision metric for the agent.
- **Time** is warm transcription time per fixture on the Node CPU backend (model load
  and download excluded).
- Language was left on Auto (the default) for the main runs; the forced-language run is
  shown separately below.

## Outputs by fixture (Auto language)

| Fixture | Expected | Model | Transcript | Raw WER | Norm WER | ms |
|---|---|---|---|---|---|---|
| task-dentist.wav (English) | add a task to call the dentist tomorrow | Tiny | and are asked to call the dentist tomorrow. | 38% | 38% | 287 |
|  |  | Base | add a task to call the dentist tomorrow. | 0% | 0% | 342 |
|  |  | Small | Add a task to call the dentist tomorrow. | 0% | 0% | 1032 |
|  |  | Moonshine | And a task to call the dentist tomorrow. | 13% | 13% | 62 |
| expense-lunch.wav (English) | spent four hundred and fifty rupees on lunch | Tiny | spent 450 rupees on lunch. | 50% | 0% | 172 |
|  |  | Base | spent 450 Rs on lunch. | 63% | 20% | 264 |
|  |  | Small | Spent 450 rupees on lunch. | 50% | 0% | 890 |
|  |  | Moonshine | Spent four hundred and fifty rupees on lunch | 0% | 0% | 67 |
| gym-forty-minutes.wav (English) | I did gym for forty minutes | Tiny | I did gym for 40 minutes. | 17% | 0% | 173 |
|  |  | Base | I did gym for 14 minutes. | 17% | 17% | 285 |
|  |  | Small | I did gym for 40 minutes. | 17% | 0% | 716 |
|  |  | Moonshine | I did gym for forty | 17% | 17% | 33 |
| habit-water.wav (English) | log my water habit | Tiny | log my water habit. | 0% | 0% | 165 |
|  |  | Base | log my water habit. | 0% | 0% | 240 |
|  |  | Small | Log my water habit. | 0% | 0% | 660 |
|  |  | Moonshine | Lock my water habit. | 25% | 25% | 32 |
| hinglish-dentist.wav (Hinglish) | mujhe kal dentist ke paas jaana hai | Tiny | I will go to the next one. | 100% | 100% | 178 |
|  |  | Base | I want to go to Dentist tomorrow. | 100% | 100% | 334 |
|  |  | Small | I have to go to the dentist tomorrow. | 114% | 114% | 968 |
|  |  | Moonshine | Muchay Cal dentist K-Pass Janahai. | 86% | 86% | 58 |
| hinglish-lunch.wav (Hinglish) | lunch pe four hundred fifty rupees kharch hue | Tiny | Launch Pay 450 rupees Kurt Hume. | 88% | 67% | 176 |
|  |  | Base | Lunch pay 450 rupees curds hue. | 63% | 33% | 268 |
|  |  | Small | Lunge pay 450 rupees Kharchu | 88% | 67% | 871 |
|  |  | Moonshine | Lunch pay 450 rupees curt | 75% | 50% | 59 |
| short-yes.wav (English) | yes | Tiny | Yes. | 0% | 0% | 146 |
|  |  | Base | Yes. | 0% | 0% | 223 |
|  |  | Small | Yes. | 0% | 0% | 627 |
|  |  | Moonshine | Yes | 0% | 0% | 9 |
| long-20s.wav (English, runtime) | task + lunch phrase repeated three times | Tiny | all three repeats, minor "at the task" | 38% | 15% | 497 |
|  |  | Base | all three repeats, "spend" for "spent" | 31% | 8% | 644 |
|  |  | Small | one repeat only | 75% | 67% | 817 |
|  |  | Moonshine | all three repeats | 31% | 8% | 419 |

The exact browser output varies slightly from Node at the same dtype (for example the
headless-Chrome e2e heard "spent 450 rupees on land." and "Lunge Bay 450 Rs. Kurt
Hugh"), so e2e assertions use robust key words rather than exact strings.

## Summary split: English commands vs Hinglish

English commands = task-dentist, expense-lunch, gym-forty-minutes, habit-water,
short-yes (5 fixtures). Hinglish = hinglish-dentist, hinglish-lunch (2 fixtures).
The runtime 20 s fixture is listed separately above because it repeats the English
commands; it is excluded from the averages below.

| Model | English raw WER | English norm WER | English avg ms | Hinglish raw WER | Hinglish norm WER | Hinglish avg ms |
|---|---|---|---|---|---|---|
| Whisper Tiny | 20.8% | 7.5% | 189 | 93.8% | 83.3% | 177 |
| Whisper Base | 15.8% | 7.3% | 271 | 81.3% | 66.7% | 301 |
| Whisper Small | 13.3% | 0.0% | 785 | 100.9% | 90.5% | 920 |
| Moonshine Tiny | 10.8% | 10.8% | 41 | 80.4% | 67.9% | 59 |

## Forced-language run on the Hinglish fixtures

Each cell is raw WER / normalised WER over the two Hinglish fixtures.

| Model | Auto | `language: "en"` | `language: "hi"` |
|---|---|---|---|
| Whisper Base | 81.3% / 66.7% | 81.3% / 66.7% | 100.0% / 91.7% |
| Whisper Small | 100.9% / 90.5% | 100.9% / 90.5% | 100.0% / 108.3% |

Forcing `en` on Hinglish produced exactly the same text as Auto for both models (the
models already chose English-like output). Forcing `hi` was not clearly better: Whisper
Base emitted "mjkaldentistke pas janahay" and Arabic-script-like gibberish for the lunch
phrase (norm WER 91.7% vs 66.7% Auto); Whisper Small emitted Devanagari for the dentist
phrase but garbled the lunch phrase (norm WER 108.3% vs 90.5% Auto). For Hinglish,
**Auto stays the recommendation**; Hindi remains available for pure Hindi speech
(Devanagari output) and the Settings hint says to keep Auto for Hinglish.

## Recommendations

- **(a) English commands: Whisper Base + English (or Auto).** Base gives **7.3%**
  normalised WER / 15.8% raw at 75.97 MiB and ~0.27 s per fixture; Auto already detects
  English, and forcing `en` on Base produced identical output on the English fixtures.
  If lowest English error matters more than download size, **Whisper Small + English**
  gives **0.0%** normalised WER / 13.3% raw (and fixes "forty", below) at 240.18 MiB and
  ~0.8 s per fixture. For English-only speed, **Moonshine Tiny** is 30.59 MiB, ~0.04 s
  and 10.8% normalised WER, but it is not multilingual.
- **(b) Hinglish: Whisper Base + Auto.** Base gives **66.7%** normalised WER / 81.3% raw
  and keeps the important amount ("Lunch pay 450 rupees…"); Tiny is worse (83.3%),
  Small is worse on Hinglish (90.5%) and Moonshine is English-only (67.9%, distorts
  Hinglish words). Forcing Hindi did not help (91.7% / 108.3%); leaving Auto on is the
  best available setting in v1.
- **Default model stays Whisper Base.** It is the best multilingual balance at 75.97
  MiB; Small is reserved for accuracy-focused users and Tiny/Moonshine for low-bandwidth
  or English-only use.

### Observed misheard number and what protects the user

In the Node run Whisper Base heard **"forty" as "14"** in "I did gym for forty minutes"
("I did gym for 14 minutes."). The transcript is inserted into the editable Ask Lifevels
box before anything happens, **nothing is saved without the user's confirmation** (write
and money tools still create proposals waiting for Confirm), and auto-send only sends
the text to the assistant, never applies a change. The user can correct "14" to "40" in
the box before confirming; Whisper Small + English read it correctly ("40").

## Download sizes (exact `q8` files fetched by Transformers.js)

| Model | config + tokenizer files + quantised encoder/decoder | Bytes | MiB |
|---|---|---|---|
| Whisper Tiny | 7 files | 43,613,734 | 41.59 |
| Whisper Base (default) | 7 files | 79,664,191 | 75.97 |
| Whisper Small | 7 files | 251,846,613 | 240.18 |
| Moonshine Tiny | 7 files | 32,079,632 | 30.59 |

## Browser timing, hosts and offline check

- Chrome on the app origin exposed WebGPU in the headless profile, so both paths were
  measured on Apple M5 with a cached Whisper Base model and `habit-water.wav`:
  **WebGPU ~2.75 s** and **forced WASM ~2.65 s** from "Transcribing…" to text in the
  textarea (Node CPU backend: 0.24–0.26 s; the browser path includes the worker and ONNX
  Runtime Web overhead; local `/vendor/ort/` assets loaded in ~1.3 s). For a short
  utterance the difference is small; the worker requests WebGPU when available and
  silently retries WASM if WebGPU loading or inference fails (unit-tested). Orca's
  embedded desktop browser also loaded with `device: "webgpu"` and showed the consent
  card, real download progress (82% observed) and "Waiting for microphone permission…"
  (no microphone there, so listening/transcribing is proved by Playwright's fake audio
  device).
- The first real browser download from Hugging Face took about 8–10 s and was cached
  under `data/stt-cache/profile`. With ORT assets now served from the app origin
  (`/vendor/ort/`), the only external hosts contacted during the e2e run were
  **`huggingface.co`** (config/tokenizer JSON) and **`us.aws.cdn.hf.co`** (the ONNX
  weights redirect), both allowed by `https://huggingface.co`, `https://*.huggingface.co`
  and `https://*.hf.co`. No third-party CDN host is in the CSP or the request log. A
  second transcription with only the app origin reachable (model cached, `context.route`
  aborting everything else) passed, and a locally served copy of the tiny model at
  `/models/...` also passed with no external requests.
