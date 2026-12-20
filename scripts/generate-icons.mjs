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

function splashSvg(width, height) {
  const shortSide = Math.min(width, height);
  const fontSize = Math.round(shortSide * 0.16);
  const cx = width / 2;
  const cy = height / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${BG}" />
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
  await sharp(svg).png({ compressionLevel: 9 }).toFile(path.join(outDir, target.file));
  console.log(`wrote public/icons/${target.file}`);
}

const splashDir = path.resolve(process.cwd(), "public/splash");
await mkdir(splashDir, { recursive: true });

const splashTargets = [
  { file: "ipad-9-7-portrait.png", width: 1536, height: 2048 },
  { file: "ipad-pro-11-portrait.png", width: 1668, height: 2388 },
  { file: "ipad-pro-12-9-portrait.png", width: 2048, height: 2732 },
  { file: "iphone-se-portrait.png", width: 750, height: 1334 },
  { file: "iphone-8-plus-portrait.png", width: 1242, height: 2208 },
  { file: "iphone-x-portrait.png", width: 1125, height: 2436 },
  { file: "iphone-xr-portrait.png", width: 828, height: 1792 },
  { file: "iphone-xs-max-portrait.png", width: 1242, height: 2688 },
  { file: "iphone-12-portrait.png", width: 1170, height: 2532 },
  { file: "iphone-12-pro-max-portrait.png", width: 1284, height: 2778 },
  { file: "iphone-14-pro-portrait.png", width: 1179, height: 2556 },
  { file: "iphone-14-pro-max-portrait.png", width: 1290, height: 2796 },
  { file: "iphone-16-pro-portrait.png", width: 1206, height: 2622 },
  { file: "iphone-16-pro-max-portrait.png", width: 1320, height: 2868 },
];

for (const target of splashTargets) {
  const svg = Buffer.from(splashSvg(target.width, target.height));
  await sharp(svg).png({ compressionLevel: 9 }).toFile(path.join(splashDir, target.file));
  console.log(`wrote public/splash/${target.file}`);
}
