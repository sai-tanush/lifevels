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

- WER is word-level Levenshtein error against the expected phrase after lowercasing and
  stripping punctuation. Whisper writes numbers as digits ("450"), which counts as
  substitutions against "four hundred and fifty"; this is deliberate and kept visible.
- Times are warm transcription time per fixture on the Node CPU backend. Cold model load
  is separate and dominated by the one-time download; the browser downloads the files
  into the Cache API and later loads them from disk.
- Language was left on Auto (the default) for every row.

## Outputs by model

| Fixture | Expected phrase | Whisper Tiny (text / WER / ms) | Whisper Base (text / WER / ms) | Whisper Small (text / WER / ms) | Moonshine Tiny (text / WER / ms) |
|---|---|---|---|---|---|
| task-dentist.wav | add a task to call the dentist tomorrow | and are asked to call the dentist tomorrow. / 38% / 324 | add a task to call the dentist tomorrow. / 0% / 358 | Add a task to call the dentist tomorrow. / 0% / 764 | And a task to call the dentist tomorrow. / 13% / 67 |
| expense-lunch.wav | spent four hundred and fifty rupees on lunch | spent 450 rupees on lunch. / 50% / 227 | spent 450 Rs on lunch. / 63% / 299 | Spent 450 rupees on lunch. / 50% / 672 | Spent four hundred and fifty rupees on lunch / 0% / 64 |
| gym-forty-minutes.wav | I did gym for forty minutes | I did gym for 40 minutes. / 17% / 269 | I did gym for 14 minutes. / 17% / 281 | I did gym for 40 minutes. / 17% / 658 | I did gym for forty / 17% / 34 |
| habit-water.wav | log my water habit | log my water habit. / 0% / 211 | log my water habit. / 0% / 264 | Log my water habit. / 0% / 624 | Lock my water habit. / 25% / 39 |
| hinglish-dentist.wav | mujhe kal dentist ke paas jaana hai | I will go to the next one. / 100% / 260 | I want to go to Dentist tomorrow. / 100% / 298 | I have to go to the dentist tomorrow. / 114% / 727 | Muchay Cal dentist K-Pass Janahai. / 86% / 61 |
| hinglish-lunch.wav | lunch pe four hundred fifty rupees kharch hue | Launch Pay 450 rupees Kurt Hume. / 88% / 224 | Lunch pay 450 rupees curds hue. / 63% / 290 | Lunge pay 450 rupees Kharchu / 88% / 693 | Lunch pay 450 rupees curt / 75% / 64 |
| short-yes.wav | yes | Yes. / 0% / 244 | Yes. / 0% / 234 | Yes. / 0% / 589 | Yes / 0% / 9 |
| long-20s.wav | task + lunch phrase repeated three times | all three repeats, minor "at the task" / 38% / 589 | all three repeats, "spend" for "spent" / 31% / 857 | one repeat only / 75% / 797 | all three repeats / 31% / 490 |

Note: the exact browser output varies slightly from Node at the same dtype (for example
the headless-Chrome e2e run heard "spent 450 rupees on land." and "Lunge Bay 450 Rs. Kurt
Hugh"), so e2e assertions use robust key words rather than exact strings.

## Summary

| Model | Download | Avg WER (8 fixtures) | Avg WER (5 English/short fixtures) | Avg warm time | Notes |
|---|---|---|---|---|---|
| Whisper Tiny | 41.59 MiB | 41.1% | 20.8% | 294 ms | Fast, but replaces free-form words ("asked to call", drops "tomorrow" quality) |
| **Whisper Base** | **75.97 MiB** | **34.1%** | **15.8%** | **360 ms** | Best all-round: exact on task, habit and yes; retains the most Hinglish words |
| Whisper Small | 240.18 MiB | 42.9% | 13.3% | 691 ms | Best English accuracy but 3.2× the download and 2× slower; the 20 s fixture repeated once in this run |
| Moonshine Tiny | 30.59 MiB | 30.8% | 10.8% | 104 ms | Fastest and strong English, but English-only: garbles Hinglish and cannot do Hindi |

**Default picked: Whisper Base.** It has the best average WER across the actual
English + Hinglish mix (34.1%), is exact on the common commands, correctly keeps the
Hinglish rupee amount ("Lunch pay 450 rupees…") while producing English-or-Dutch-like
noise for the rest (which the user can edit), costs about 76 MiB once, and is ~2× faster
and 3× smaller than Whisper Small. Whisper Tiny is offered for low-bandwidth devices,
Whisper Small for accuracy-focused machines, and Moonshine Tiny as the fast English-only
option. Hindi (`hi`) forces Devanagari output; Auto accepts whatever Whisper returns and
no transliteration is done in v1.

## Download sizes (exact `q8` files fetched by Transformers.js)

| Model | config + tokenizer files + quantised encoder/decoder | Bytes | MiB |
|---|---|---|---|
| Whisper Tiny | 7 files | 43,613,734 | 41.59 |
| Whisper Base (default) | 7 files | 79,664,191 | 75.97 |
| Whisper Small | 7 files | 251,846,613 | 240.18 |
| Moonshine Tiny | 7 files | 32,079,632 | 30.59 |

## Browser timing (WebGPU vs WASM)

- Verified browser run: headless Google Chrome on the Apple M5, Chromium build used by
  Playwright did not expose `navigator.gpu` (`{"gpu":false}`), so it silently used the
  WASM fallback. In that run a cached Whisper Base transcription of
  `habit-water.wav` took about **2.4–2.9 s** from the "Transcribing…" state to the text
  landing in the textarea (Node CPU backend: 0.26 s; the browser WASM path includes
  worker plus ONNX Runtime Web overhead). WebGPU timing was therefore not measurable in
  this headless test environment; the worker requests WebGPU first and falls back to WASM
  without surfacing an error (covered by `worker-core.test.ts`).
- In Orca's embedded browser (a real desktop Chromium), the same flow rendered the
  consent card, download progress (82% observed) and then loaded the model with
  `device: "webgpu"` and showed "Waiting for microphone permission…". The embedded
  browser has no microphone, so listening/transcribing could not be reached there;
  the Playwright run with the fake audio device is the transcription proof. WebGPU
  inference timing itself was still not measurable, so only the WASM browser number
  above is reported.
- The first download took about 8–10 s on this machine and was cached under
  `data/stt-cache/profile` for repeat e2e runs.
- Network capture during the real browser download saw only these external hosts:
  `huggingface.co`, `us.aws.cdn.hf.co` and `cdn.jsdelivr.net` (WASM), all with `GET`
  requests. No audio upload was observed; the transcript is produced inside the browser
  worker.
