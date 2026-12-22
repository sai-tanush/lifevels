import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { renderEmail } from "../src/server/email/render";
import { sampleVariables } from "../src/server/email/samples";
import { EMAIL_TEMPLATES } from "../src/server/email/types";

const MAX_PNG_BYTES = 150 * 1024;

async function compressPng(file: string): Promise<void> {
  const stat = fs.statSync(file);
  if (stat.size <= MAX_PNG_BYTES) return;
  await sharp(file)
    .png({ compressionLevel: 9, palette: true, quality: 90 })
    .toFile(`${file}.tmp`);
  fs.renameSync(`${file}.tmp`, file);
}

async function main() {
  const outDir = path.resolve(process.cwd(), "docs/email-previews");
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const template of EMAIL_TEMPLATES) {
      const rendered = renderEmail(template, sampleVariables(template));
      const htmlFile = path.join(outDir, `${template}.html`);
      fs.writeFileSync(htmlFile, rendered.html, "utf8");
      const url = `file://${htmlFile}`;

      for (const [suffix, width] of [
        ["", 600],
        ["-mobile", 390],
      ] as const) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          deviceScaleFactor: 1,
        });
        await page.goto(url, { waitUntil: "load" });
        const pngFile = path.join(outDir, `${template}${suffix}.png`);
        await page.screenshot({ path: pngFile, fullPage: true });
        await page.close();
        await compressPng(pngFile);
        const size = Math.round(fs.statSync(pngFile).size / 1024);
        console.log(`[email:preview] ${template}${suffix}: ${width}px, ${size} KB`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`Wrote previews to docs/email-previews/.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
