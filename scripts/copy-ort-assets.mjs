// Copies the ONNX Runtime Web files that Transformers.js 4.3.2 requests
// (`ort-wasm-simd-threaded.asyncify.mjs` and `.wasm` for this pinned
// `onnxruntime-web` build) into public/vendor/ort so they are served from the
// app origin instead of a third-party CDN. Run by postinstall and prebuild.

import fs from "node:fs";
import path from "node:path";

const FILES = [
  "ort-wasm-simd-threaded.asyncify.mjs",
  "ort-wasm-simd-threaded.asyncify.wasm",
];

const root = process.cwd();
const sourceDir = path.join(root, "node_modules", "onnxruntime-web", "dist");
const targetDir = path.join(root, "public", "vendor", "ort");

fs.mkdirSync(targetDir, { recursive: true });

for (const file of FILES) {
  const source = path.join(sourceDir, file);
  if (!fs.existsSync(source)) {
    throw new Error(
      `Missing ${path.relative(root, source)}. Run npm install before building the voice assets.`,
    );
  }
  const target = path.join(targetDir, file);
  fs.copyFileSync(source, target);
}

console.log(`[ort] copied ${FILES.length} files to ${path.relative(root, targetDir)}/`);
