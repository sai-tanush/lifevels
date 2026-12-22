# Third-party licences

Verified on 2026-12-23 from the installed `node_modules` licence files, npm package
metadata and the Hugging Face model cards (plus the upstream repositories where a model
card does not carry a licence field). The on-device voice input feature is the only
feature that ships these browser ML packages.

## Browser runtime packages

| Package | Pinned version | Licence | Evidence |
|---|---|---|---|
| `@huggingface/transformers` | `4.3.2` (exact) | Apache-2.0 | `node_modules/@huggingface/transformers/LICENSE` (Apache License 2.0 text) and `package.json` |
| `onnxruntime-web` | `1.31.0-dev.20260914-8d85527a0` | MIT | `package.json` `"license": "MIT"`; the npm package has no LICENSE file, its README points to the ONNX Runtime repository whose `LICENSE` is MIT (`github.com/microsoft/onnxruntime`) |
| `onnxruntime-common` | `1.31.0-dev.20260911-2a43ec07e` (nested under `onnxruntime-web`); `1.30.0` for Node | MIT | `package.json` `"license": "MIT"`; no LICENSE file in the npm package |
| `@huggingface/jinja` | `0.5.13` | MIT | `node_modules/@huggingface/jinja/LICENSE` (MIT, Copyright (c) 2023 Hugging Face) |
| `@huggingface/tokenizers` | `0.2.0` | Apache-2.0 | `node_modules/@huggingface/tokenizers/LICENSE` (Apache License 2.0 text) |

Installed but Node-only (not shipped to the browser worker): `onnxruntime-node` `1.30.0`
(MIT, `package.json`) and `sharp` `0.35.6` (Apache-2.0, `node_modules/sharp/LICENSE`;
also used by Next.js). ONNX Runtime Web is self-hosted: `scripts/copy-ort-assets.mjs`
(called from `postinstall` and `prebuild`) copies the files that Transformers.js 4.3.2 /
`onnxruntime-web` 1.31.0-dev requests for WASM and WebGPU —
`ort-wasm-simd-threaded.asyncify.mjs` and `ort-wasm-simd-threaded.asyncify.wasm` — from
`node_modules/onnxruntime-web/dist/` into `public/vendor/ort/` (git-ignored and produced
in the Docker build too). The worker serves them from the app origin via
`env.backends.onnx.wasm.wasmPaths = "/vendor/ort/"`; no third-party CDN is allowed or
contacted at runtime.

## Speech models

The browser downloads quantised ONNX weights from Hugging Face (or the configured
`NEXT_PUBLIC_STT_MODEL_HOST` mirror; see `docs/AGENT.md`). Sizes below are the exact sum of
the seven files Transformers.js fetches at dtype `q8`.

| Model | Repository / revision | Files size | Licence verified | Notes |
|---|---|---|---|---|
| Whisper Tiny | `onnx-community/whisper-tiny` @ `ff4177021cc41f7db950912b73ea4fdf7d01d8e7` | 43,613,734 bytes (41.59 MiB) | Model card has no `license` field; card `base_model` is `openai/whisper-tiny`, whose model card declares `apache-2.0`; upstream `openai/whisper` repository `LICENSE` is MIT (Copyright 2022 OpenAI) | OpenAI Whisper model; ONNX conversion by Hugging Face community |
| Whisper Base (default) | `onnx-community/whisper-base` @ `27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c` | 79,664,191 bytes (75.97 MiB) | Model card declares `license: apache-2.0`; card `base_model` is `openai/whisper-base` (`apache-2.0`); upstream code repository `LICENSE` is MIT | Default multilingual model |
| Whisper Small | `onnx-community/whisper-small` @ `36050c46d777d46dc4b5f43f6d90574fc38f8732` | 251,846,613 bytes (240.18 MiB) | Model card has no `license` field; card `base_model` is `openai/whisper-small`, whose model card declares `apache-2.0`; upstream code repository `LICENSE` is MIT | Larger optional model |
| Moonshine Tiny | `onnx-community/moonshine-tiny-ONNX` @ `a6da1241cd305dcd64eab1edbd615f2bb9aabb95` | 32,079,632 bytes (30.59 MiB) | Model card declares `license: mit`; `base_model` is `UsefulSensors/moonshine-tiny` whose card is MIT; upstream `moonshine-ai/moonshine` licence text says English Tiny and Base models are MIT | English-only option; not for Hindi/Hinglish |

Note on Whisper licensing: the task brief described Whisper as MIT. The upstream
OpenAI code licence is MIT, while the official Hugging Face model cards
(`openai/whisper-tiny`, `openai/whisper-base`, `openai/whisper-small`) declare the weights
as Apache-2.0, and the ONNX conversion cards inherit or declare Apache-2.0. Both are
permissive open-source licences; this document records the actual files rather than the
brief's shorthand.

## Test audio fixtures

`e2e/fixtures/voice/*.wav` were generated locally with macOS `say` (`Rishi` and `Tara`
en_IN voices) and `afconvert` to 16 kHz mono 16-bit PCM. They contain only synthesised
test sentences, no third-party recordings. The 20-second fixture is generated at test time
into a temporary file so every committed fixture stays under 150 KB.
