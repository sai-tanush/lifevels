import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const BG = "#191919";
const FG = "#FFFFFF";

/**
 * Monogram "27" centred in a square. `pad` shrinks the glyph for maskable icons
 * so it stays inside the 80% safe zone.
 */
function iconSvg(size, { radius = 0, pad = 0.62, fontScale = 0.5 } = {}) {
  const fontSize = Math.round(size * fontScale * pad);
  const cx = size / 2;
  const cy = size / 2;
  const radiusAttr = radius > 0 ? `rx="${radius}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" ${radiusAttr} fill="${BG}" />
  <text x="${cx}" y="${cy}" dy="0.35em" text-anchor="middle"
    font-family="'SF Mono', 'Menlo', 'DejaVu Sans Mono', 'Liberation Mono', monospace"
    font-size="${fontSize}" font-weight="700" letter-spacing="${-fontSize * 0.04}"
    fill="${FG}">27</text>
</svg>`;
}

const outDir = path.resolve(process.cwd(), "public/icons");
await mkdir(outDir, { recursive: true });

const targets = [
  { file: "icon-192.png", size: 192, opts: { radius: 42 } },
  { file: "icon-512.png", size: 512, opts: { radius: 112 } },
  { file: "icon-maskable-512.png", size: 512, opts: { radius: 0, pad: 0.78, fontScale: 0.44 } },
  { file: "apple-touch-icon.png", size: 180, opts: { radius: 0, pad: 0.68 } },
];

for (const target of targets) {
  const svg = Buffer.from(iconSvg(target.size, target.opts));
  await sharp(svg)
    .png({ compressionLevel: 9 })
    .toFile(path.join(outDir, target.file));
  console.log(`wrote public/icons/${target.file}`);
}
