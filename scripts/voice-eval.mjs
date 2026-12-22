// Accuracy/timing harness for docs/agent/VOICE_REPORT.md.
// Usage: node scripts/voice-eval.mjs [--models tiny,base,small] [--cache /tmp/voice-eval-cache]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline, env } from "@huggingface/transformers";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const cacheDir = flag("--cache", path.join(os.tmpdir(), "planvell-voice-eval-cache"));
const modelKeys = flag("--models", "tiny,base,small,moonshine").split(",");
env.cacheDir = cacheDir;
env.logLevel = "error";

const modelMap = {
  tiny: { label: "Whisper Tiny", repo: "onnx-community/whisper-tiny" },
  base: { label: "Whisper Base", repo: "onnx-community/whisper-base" },
  small: { label: "Whisper Small", repo: "onnx-community/whisper-small" },
  moonshine: { label: "Moonshine Tiny", repo: "onnx-community/moonshine-tiny-ONNX" },
};

const fixtureDir = path.resolve(process.cwd(), "e2e/fixtures/voice");
const fixtures = [
  { name: "task-dentist.wav", expected: "add a task to call the dentist tomorrow" },
  { name: "expense-lunch.wav", expected: "spent four hundred and fifty rupees on lunch" },
  { name: "gym-forty-minutes.wav", expected: "I did gym for forty minutes" },
  { name: "habit-water.wav", expected: "log my water habit" },
  { name: "hinglish-dentist.wav", expected: "mujhe kal dentist ke paas jaana hai" },
  { name: "hinglish-lunch.wav", expected: "lunch pe four hundred fifty rupees kharch hue" },
  { name: "short-yes.wav", expected: "yes" },
];

function readWav(filePath) {
  const buffer = fs.readFileSync(filePath);
  const dataIndex = buffer.indexOf(Buffer.from("data"));
  const dataStart = dataIndex + 8;
  const count = Math.floor((buffer.length - dataStart) / 2);
  const audio = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    audio[i] = buffer.readInt16LE(dataStart + i * 2) / 32768;
  }
  return audio;
}

function pcmWav(filePath) {
  const buffer = fs.readFileSync(filePath);
  const dataIndex = buffer.indexOf(Buffer.from("data"));
  return buffer.subarray(dataIndex + 8);
}

function buildLongFixture() {
  const first = pcmWav(path.join(fixtureDir, "task-dentist.wav"));
  const second = pcmWav(path.join(fixtureDir, "expense-lunch.wav"));
  const silence = Buffer.alloc(16_000 * 2);
  const parts = [];
  let seconds = 0;
  while (seconds < 20) {
    parts.push(first, silence, second, silence);
    seconds += 2.49 + 1 + 2.96 + 1;
  }
  parts.push(silence);
  const pcm = Buffer.concat(parts);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16_000, 24);
  header.writeUInt32LE(32_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  const out = path.join(os.tmpdir(), `planvell-voice-eval-long-${process.pid}.wav`);
  fs.writeFileSync(out, Buffer.concat([header, pcm]));
  return out;
}

const longPath = buildLongFixture();
fixtures.push({
  name: "long-20s.wav",
  file: longPath,
  expected:
    "add a task to call the dentist tomorrow spent four hundred and fifty rupees on lunch add a task to call the dentist tomorrow spent four hundred and fifty rupees on lunch add a task to call the dentist tomorrow spent four hundred and fifty rupees on lunch",
});

function words(text) {
  return text
    .toLowerCase()
    .replace(/[.,!?;:।"]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

function wer(expected, actual) {
  const ref = words(expected);
  const hyp = words(actual);
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;
  return levenshtein(ref, hyp) / ref.length;
}

const results = {};
for (const key of modelKeys) {
  const model = modelMap[key];
  if (!model) continue;
  const loadStart = Date.now();
  let transcriber;
  try {
    transcriber = await pipeline("automatic-speech-recognition", model.repo, {
      dtype: "q8",
      device: "cpu",
      progress_callback: () => {},
    });
  } catch (error) {
    console.error(`LOAD_FAIL ${key}: ${error.message}`);
    continue;
  }
  const loadMs = Date.now() - loadStart;
  const rows = [];
  for (const fixture of fixtures) {
    const file = fixture.file ?? path.join(fixtureDir, fixture.name);
    const audio = readWav(file);
    const started = Date.now();
    let text = "";
    try {
      const output = await transcriber(audio, {
        language: null,
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      text = (Array.isArray(output) ? output[0]?.text : output?.text) ?? "";
    } catch (error) {
      text = `ERROR: ${error.message}`;
    }
    const ms = Date.now() - started;
    rows.push({
      fixture: fixture.name,
      expected: fixture.expected,
      text: text.trim(),
      ms,
      wer: wer(fixture.expected, text),
    });
  }
  results[key] = { label: model.label, repo: model.repo, loadMs, rows };
  if (typeof transcriber.dispose === "function") await transcriber.dispose();
  console.error(`${key} done (load ${loadMs} ms)`);
}
fs.rmSync(longPath, { force: true });
console.log(JSON.stringify(results, null, 2));
