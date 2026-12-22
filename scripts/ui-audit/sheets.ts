import fs from "node:fs";
import path from "node:path";
import type { Browser } from "@playwright/test";

export type SheetShot = {
  route: string;
  routeSlug: string;
  width: number;
  theme: string;
  file: string;
  area?: string;
  state?: boolean;
};

export function areaForRoute(route: string): string {
  const pathname = route.split("?")[0] ?? route;
  if (pathname === "/login" || pathname === "/welcome") return "auth-onboarding";
  if (pathname === "/analytics" || pathname.startsWith("/analytics/")) return "analytics";
  if (pathname === "/gym" || pathname.startsWith("/gym/")) return "gym";
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings";
  if (pathname === "/finance" || pathname.startsWith("/finance/")) return "finance";
  if (
    pathname === "/hobbies" ||
    pathname.startsWith("/hobbies/") ||
    pathname === "/body" ||
    pathname === "/learning" ||
    pathname.startsWith("/learning/")
  ) {
    return "life";
  }
  return "planning";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sheetHtml(shots: SheetShot[], desktop: boolean): string {
  const columns = desktop ? 2 : 4;
  const maxHeight = desktop ? 620 : 700;
  const cells = shots
    .map((shot) => {
      const data = fs.readFileSync(shot.file).toString("base64");
      return `<div class="cell">
  <div class="label"><span>${escapeHtml(shot.route)}</span><span>${shot.width}px · ${escapeHtml(shot.theme)}</span></div>
  <div class="imgwrap"><img src="data:image/png;base64,${data}" alt=""></div>
</div>`;
    })
    .join("\n");
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ecebe8; }
  body { padding: 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #37352f; }
  .grid { display: grid; grid-template-columns: repeat(${columns}, minmax(0, 1fr)); gap: 12px; align-items: start; }
  .cell { background: #ffffff; border: 1px solid #d9d8d4; border-radius: 6px; overflow: hidden; }
  .label { display: flex; justify-content: space-between; gap: 8px; padding: 6px 9px; border-bottom: 1px solid #e5e4e0; font-size: 12px; line-height: 1.3; background: #f7f7f5; }
  .label span:first-child { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .label span:last-child { color: #6b6a66; white-space: nowrap; }
  .imgwrap { max-height: ${maxHeight}px; overflow: hidden; background: #ffffff; }
  .imgwrap img { display: block; width: 100%; height: auto; }
</style></head>
<body><div class="grid">
${cells}
</div></body></html>`;
}

export async function buildContactSheets(
  browser: Browser,
  shots: SheetShot[],
  routes: string[],
  outDir: string,
): Promise<string[]> {
  const sheetsDir = path.join(outDir, "sheets");
  fs.mkdirSync(sheetsDir, { recursive: true });
  for (const existing of fs.readdirSync(sheetsDir)) {
    if (existing.endsWith(".jpg")) fs.rmSync(path.join(sheetsDir, existing), { force: true });
  }

  const routeOrder = new Map(routes.map((route, index) => [route, index]));
  const groups = new Map<string, { area: string; theme: string; device: string; shots: SheetShot[] }>();
  for (const shot of shots) {
    const area = areaForRoute(shot.route);
    const device = shot.width >= 1024 ? "desktop" : "mobile";
    const key = `${area}::${shot.theme}::${device}`;
    const group = groups.get(key) ?? { area, theme: shot.theme, device, shots: [] };
    group.shots.push(shot);
    groups.set(key, group);
  }

  const areaOrder = [
    "planning",
    "life",
    "finance",
    "analytics",
    "gym",
    "settings",
    "auth-onboarding",
  ];
  const themeOrder = ["light", "dark"];
  const sortedGroups = [...groups.values()].sort(
    (a, b) =>
      areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) ||
      themeOrder.indexOf(a.theme) - themeOrder.indexOf(b.theme) ||
      a.device.localeCompare(b.device),
  );

  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const written: string[] = [];
  try {
    for (const group of sortedGroups) {
      const desktop = group.device === "desktop";
      const chunkSize = desktop ? 4 : 8;
      const sorted = [...group.shots].sort(
        (a, b) =>
          (routeOrder.get(a.route) ?? 999) - (routeOrder.get(b.route) ?? 999) ||
          a.width - b.width,
      );
      let sheetIndex = 1;
      for (let i = 0; i < sorted.length; i += chunkSize) {
        const chunk = sorted.slice(i, i + chunkSize);
        await page.setContent(sheetHtml(chunk, desktop), { waitUntil: "load" });
        await page
          .waitForFunction(() =>
            Array.from(document.images).every((image) => image.complete),
          )
          .catch(() => {});
        const filename = `${group.area}-${group.theme}-${group.device}-${sheetIndex}.jpg`;
        const target = path.join(sheetsDir, filename);
        await page.screenshot({ path: target, type: "jpeg", quality: 70, fullPage: true });
        written.push(target);
        sheetIndex += 1;
      }
    }
  } finally {
    await context.close();
  }
  return written;
}


function stateSheetHtml(shots: SheetShot[], desktop: boolean): string {
  const columns = desktop ? 2 : 4;
  const maxHeight = desktop ? 620 : 700;
  const cells = shots
    .map((shot) => {
      const data = fs.readFileSync(shot.file).toString("base64");
      const label = shot.route.split(":").slice(1).join(":") || shot.route;
      return `<div class="cell">
  <div class="label"><span>${escapeHtml(label)}</span><span>${shot.width}px · ${escapeHtml(shot.theme)}</span></div>
  <div class="imgwrap"><img src="data:image/png;base64,${data}" alt=""></div>
</div>`;
    })
    .join("\n");
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ecebe8; }
  body { padding: 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #37352f; }
  .grid { display: grid; grid-template-columns: repeat(${columns}, minmax(0, 1fr)); gap: 12px; align-items: start; }
  .cell { background: #ffffff; border: 1px solid #d9d8d4; border-radius: 6px; overflow: hidden; }
  .label { display: flex; justify-content: space-between; gap: 8px; padding: 6px 9px; border-bottom: 1px solid #e5e4e0; font-size: 12px; line-height: 1.3; background: #f7f7f5; }
  .label span:first-child { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .label span:last-child { color: #6b6a66; white-space: nowrap; }
  .imgwrap { max-height: ${maxHeight}px; overflow: hidden; background: #ffffff; }
  .imgwrap img { display: block; width: 100%; height: auto; }
</style></head>
<body><div class="grid">
${cells}
</div></body></html>`;
}

export async function buildStateSheets(
  browser: Browser,
  shots: SheetShot[],
  outDir: string,
): Promise<string[]> {
  const sheetsDir = path.join(outDir, "sheets");
  fs.mkdirSync(sheetsDir, { recursive: true });
  for (const existing of fs.readdirSync(sheetsDir)) {
    if (existing.startsWith("states-") && existing.endsWith(".jpg")) {
      fs.rmSync(path.join(sheetsDir, existing), { force: true });
    }
  }
  const areaOrder = ["wizard", "tours", "dialogs", "empty", "loading", "errors"];
  const themeOrder = ["light", "dark"];
  const groups = new Map<string, { area: string; theme: string; device: string; shots: SheetShot[] }>();
  for (const shot of shots) {
    const area = shot.area ?? "dialogs";
    const device = shot.width >= 1024 ? "desktop" : "mobile";
    const key = `${area}::${shot.theme}::${device}`;
    const group = groups.get(key) ?? { area, theme: shot.theme, device, shots: [] };
    group.shots.push(shot);
    groups.set(key, group);
  }
  const sortedGroups = [...groups.values()].sort(
    (a, b) =>
      areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) ||
      themeOrder.indexOf(a.theme) - themeOrder.indexOf(b.theme) ||
      a.device.localeCompare(b.device),
  );
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const written: string[] = [];
  try {
    for (const group of sortedGroups) {
      const desktop = group.device === "desktop";
      const chunkSize = desktop ? 4 : 8;
      const sorted = [...group.shots].sort(
        (a, b) => a.route.localeCompare(b.route) || a.width - b.width,
      );
      let sheetIndex = 1;
      for (let i = 0; i < sorted.length; i += chunkSize) {
        const chunk = sorted.slice(i, i + chunkSize);
        await page.setContent(stateSheetHtml(chunk, desktop), { waitUntil: "load" });
        await page
          .waitForFunction(() =>
            Array.from(document.images).every((image) => image.complete),
          )
          .catch(() => {});
        const filename = `states-${group.area}-${group.theme}-${group.device}-${sheetIndex}.jpg`;
        const target = path.join(sheetsDir, filename);
        await page.screenshot({ path: target, type: "jpeg", quality: 70, fullPage: true });
        written.push(target);
        sheetIndex += 1;
      }
    }
  } finally {
    await context.close();
  }
  return written;
}
