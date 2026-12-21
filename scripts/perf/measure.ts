import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser } from "playwright";
import { SignJWT } from "jose";

type PageTarget = { name: string; path: string };

const ANALYTICS_TABS = [
  "overview",
  "goals",
  "habits",
  "body",
  "learning",
  "finance",
  "gym",
  "mood",
] as const;

const TARGETS: PageTarget[] = [
  { name: "/dashboard", path: "/dashboard" },
  { name: "/daily", path: "/daily" },
  { name: "/goals", path: "/goals" },
  { name: "/tasks", path: "/tasks" },
  { name: "/finance", path: "/finance" },
  { name: "/finance/transactions", path: "/finance/transactions" },
  ...ANALYTICS_TABS.map((tab) => ({
    name: `/analytics (${tab}, Year)`,
    path: `/analytics?range=year&tab=${tab}`,
  })),
  { name: "/gym", path: "/gym" },
  { name: "/gym/records", path: "/gym/records" },
];

const TTFB_FLAG_MS = 800;

type RunResult = {
  ttfbMs: number;
  fullLoadMs: number;
  status: number;
  wallMs: number;
};

type PageResult = {
  name: string;
  path: string;
  runs: RunResult[];
  ttfbMedianMs: number;
  fullLoadMedianMs: number;
  flagged: boolean;
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  const inline = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return inline?.slice(name.length + 3);
}

async function sessionToken(secret: string): Promise<string> {
  return new SignJWT({ role: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("owner")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: "chrome", headless: true });
  } catch {
    return await chromium.launch({ headless: true });
  }
}

async function measure(
  browser: Browser,
  baseUrl: string,
  token: string,
  target: PageTarget,
  runs: number,
): Promise<PageResult> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: "block",
  });
  await context.addCookies([
    {
      name: "planner_session",
      value: token,
      url: baseUrl,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send("Network.setCacheDisabled", { cacheDisabled: true });

  const results: RunResult[] = [];
  for (let run = 0; run < runs; run += 1) {
    await page.goto("about:blank");
    const wallStart = Date.now();
    const response = await page.goto(`${baseUrl}${target.path}`, {
      waitUntil: "load",
      timeout: 90_000,
    });
    const wallMs = Date.now() - wallStart;
    const status = response?.status() ?? 0;
    let timing = { ttfbMs: 0, fullLoadMs: 0 };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        timing = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0] as
            PerformanceNavigationTiming | undefined;
          if (!nav) return { ttfbMs: 0, fullLoadMs: 0 };
          const ttfbMs = Math.max(0, nav.responseStart - (nav.requestStart || 0));
          const fullLoadMs = Math.max(nav.loadEventEnd, nav.domContentLoadedEventEnd);
          return { ttfbMs, fullLoadMs };
        });
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await page.waitForTimeout(150);
        await page.waitForLoadState("load").catch(() => undefined);
      }
    }
    results.push({
      ttfbMs: Math.round(timing.ttfbMs),
      fullLoadMs: Math.round(timing.fullLoadMs),
      status,
      wallMs,
    });
  }
  await context.close();

  const ttfbMedianMs = Math.round(median(results.map((r) => r.ttfbMs)));
  const fullLoadMedianMs = Math.round(median(results.map((r) => r.fullLoadMs)));
  return {
    name: target.name,
    path: target.path,
    runs: results,
    ttfbMedianMs,
    fullLoadMedianMs,
    flagged: ttfbMedianMs > TTFB_FLAG_MS,
  };
}

async function main(): Promise<void> {
  const baseUrl = argValue("base-url") ?? process.env.BASE_URL ?? "http://127.0.0.1:4790";
  const runs = Number(argValue("runs") ?? 3);
  const out = argValue("out") ?? process.env.PERF_OUT;
  const secret =
    process.env.SESSION_SECRET?.trim() || "perf-session-secret-change-me-0123456789abcdef";
  const token = await sessionToken(secret);
  const browser = await launch();
  const results: PageResult[] = [];
  try {
    for (const target of TARGETS) {
      const result = await measure(browser, baseUrl, token, target, runs);
      results.push(result);
      const status = result.flagged ? "FLAG" : "ok";
      console.log(
        `${result.name.padEnd(36)} ttfb=${String(result.ttfbMedianMs).padStart(5)}ms full=${String(result.fullLoadMedianMs).padStart(5)}ms runs=${result.runs.map((r) => r.ttfbMs).join("/")} ${status}`,
      );
    }
  } finally {
    await browser.close();
  }

  console.log(
    "\n| Page | TTFB median (ms) | TTFB runs (ms) | Full load median (ms) | Full load runs (ms) | Status |",
  );
  console.log("| --- | ---: | --- | ---: | --- | --- |");
  for (const result of results) {
    console.log(
      `| ${result.name} | ${result.ttfbMedianMs} | ${result.runs.map((r) => r.ttfbMs).join(", ")} | ${result.fullLoadMedianMs} | ${result.runs.map((r) => r.fullLoadMs).join(", ")} | ${result.flagged ? "FLAG (>800)" : "ok"} |`,
    );
  }
  const flagged = results.filter((result) => result.flagged);
  console.log(
    `\nFlagged (TTFB > ${TTFB_FLAG_MS} ms): ${flagged.length === 0 ? "none" : flagged.map((r) => r.name).join(", ")}`,
  );

  if (out) {
    const outPath = path.resolve(process.cwd(), out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          baseUrl,
          runs,
          measuredAt: new Date().toISOString(),
          thresholdMs: TTFB_FLAG_MS,
          results,
        },
        null,
        2,
      ),
    );
    console.log(`Wrote ${outPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
