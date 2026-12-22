import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { auditRoutes } from "../../e2e/route-list";
import { CHANGELOG_VERSION } from "../../src/lib/changelog";
import {
  routeSlug,
  runPageChecks,
  trackPageErrors,
  waitForRouteReady,
  type Finding,
  type FindingDraft,
} from "./checks";
import { writeAuditOutput } from "./report";
import { buildContactSheets, buildStateSheets, type SheetShot } from "./sheets";
import { runStatesAudit } from "./states";

const E2E_TEST_LOGIN_SECRET = "ui-audit-test-login-secret-0123456789";
const SESSION_SECRET = "ui-audit-session-secret-please-change-0123456789abcdef";
const AUDIT_EMAIL = "audit-owner@example.com";

type Options = {
  db: string;
  out: string;
  routes: string[] | null;
  widths: number[];
  themes: string[];
  concurrency: number;
  skipBuild: boolean;
  skipSheets: boolean;
  states: boolean;
};

function usage(): string {
  return [
    "Usage: npm run ui:audit -- --db <path> --out <dir> [options]",
    "",
    "Options:",
    "  --states                Audit interactive states instead of routes",
    "  --routes a,b            Audit only these routes (path or slug)",
    "  --widths 360,390,768,1280,1600",
    "  --themes light,dark",
    "  --concurrency 4         Parallel viewport/theme workers",
    "  --skip-build            Reuse the existing .next production build",
    "  --skip-sheets           Skip contact sheet generation",
  ].join("\n");
}

function parseIntList(raw: string, flag: string): number[] {
  const values = raw
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item));
  if (values.length === 0) throw new Error(`No valid numbers for ${flag}: ${raw}`);
  return values;
}

function parseArgs(argv: string[]): Options {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument: ${arg}\n\n${usage()}`);
    }
    const eq = arg.indexOf("=");
    if (eq > 0) {
      values.set(arg.slice(2, eq), arg.slice(eq + 1));
      continue;
    }
    const key = arg.slice(2);
    if (key === "skip-build" || key === "skip-sheets" || key === "states") {
      flags.add(key);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      throw new Error(`Missing value for --${key}\n\n${usage()}`);
    }
    values.set(key, next);
    i += 1;
  }
  const states = flags.has("states");
  const db = values.get("db")?.trim() || (states ? "./data/demo.db" : "");
  const out = values.get("out")?.trim() || (states ? "./data/ui-audit/states" : "");
  if (!db || !out) {
    throw new Error(`Both --db and --out are required.\n\n${usage()}`);
  }
  const routesRaw = values.get("routes");
  const widthsRaw = values.get("widths");
  const themesRaw = values.get("themes");
  const concurrencyRaw = values.get("concurrency");
  const themes = themesRaw
    ? themesRaw
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    : ["light", "dark"];
  for (const theme of themes) {
    if (theme !== "light" && theme !== "dark") {
      throw new Error(`Unknown theme: ${theme}`);
    }
  }
  const concurrency = concurrencyRaw ? Number(concurrencyRaw) : 4;
  return {
    db,
    out,
    routes: routesRaw
      ? routesRaw
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : null,
    widths: widthsRaw
      ? parseIntList(widthsRaw, "--widths")
      : states
        ? [390, 1280]
        : [360, 390, 768, 1280, 1600],
    themes: themes.length > 0 ? themes : ["light", "dark"],
    concurrency: Number.isFinite(concurrency) && concurrency > 0 ? Math.floor(concurrency) : 4,
    skipBuild: flags.has("skip-build"),
    skipSheets: flags.has("skip-sheets"),
    states,
  };
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address === "object") {
        const port = address.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error("Could not determine a free port.")));
      }
    });
  });
}

function copyDatabase(source: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dest}${suffix}`, { force: true });
  }
  if (!fs.existsSync(source)) {
    console.warn(`[ui-audit] Input database not found at ${source}; using an empty one.`);
    fs.writeFileSync(dest, "");
    return;
  }
  if (fs.statSync(source).size === 0) {
    fs.writeFileSync(dest, "");
    return;
  }
  try {
    const sqlite = new Database(source, { readonly: true });
    try {
      sqlite.pragma("busy_timeout = 5000");
      const escaped = dest.replace(/'/g, "''");
      sqlite.exec(`VACUUM INTO '${escaped}'`);
    } finally {
      sqlite.close();
    }
  } catch (error) {
    console.warn(
      `[ui-audit] SQLite copy failed (${error instanceof Error ? error.message : String(error)}); falling back to file copy.`,
    );
    fs.copyFileSync(source, dest);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function serverEnv(port: number, dbPath: string, tmpDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    DATABASE_PATH: dbPath,
    SYSTEM_DATABASE_PATH: path.join(tmpDir, "audit.system.db"),
    USERS_DIR: path.join(tmpDir, "audit-users"),
    BACKUP_DIR: path.join(tmpDir, "audit-backups"),
    SESSION_SECRET,
    APP_PASSWORD: "ui-audit",
    OWNER_EMAIL: AUDIT_EMAIL,
    ALLOWED_EMAILS: "",
    SIGNUP_MODE: "open",
    APP_URL: "",
    E2E_TEST_LOGIN_SECRET,
    E2E_ALLOW_TEST_LOGIN: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    GMAIL_ALERTS_ENABLED: "true",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    GMAIL_API_BASE: "",
    GMAIL_OAUTH_BASE: "",
    STRAVA_CLIENT_ID: "",
    STRAVA_CLIENT_SECRET: "",
    STRAVA_WEBHOOK_VERIFY_TOKEN: "",
    VAPID_PUBLIC_KEY: "",
    VAPID_PRIVATE_KEY: "",
    VAPID_SUBJECT: "",
    AMFI_NAV_URL: "",
  };
  return env;
}

async function waitForServer(
  baseUrl: string,
  child: ChildProcess,
  logs: string[],
  timeoutMs = 90_000,
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Production server exited with code ${child.exitCode}.\n${logs.join("")}`);
    }
    try {
      const response = await fetch(`${baseUrl}/login`, { redirect: "manual" });
      if (response.status >= 200 && response.status < 500) return;
    } catch {
      // server still starting
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for the production server.\n${logs.join("")}`);
}

async function stopChild(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function prepareDatabase(dbPath: string): void {
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const upsert = sqlite.prepare(
      "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
    );
    const now = Date.now();
    upsert.run("onboarding.status", "skipped", now);
    upsert.run("whatsnew.seen_version", CHANGELOG_VERSION, now);
  } finally {
    sqlite.close();
  }
}

function selectRoutes(all: string[], requested: string[] | null): string[] {
  if (!requested || requested.length === 0) return all;
  const selected: string[] = [];
  for (const raw of requested) {
    const token = raw.trim();
    if (!token) continue;
    const tokenSlug = routeSlug(token);
    const normalizedPath = token.startsWith("/") ? token.split("?")[0] : `/${token.split("?")[0]}`;
    const matches = all.filter((route) => {
      const pathname = route.split("?")[0];
      return (
        route === token ||
        pathname === normalizedPath ||
        routeSlug(route) === tokenSlug
      );
    });
    if (matches.length > 0) {
      for (const match of matches) {
        if (!selected.includes(match)) selected.push(match);
      }
    } else if (token.startsWith("/")) {
      selected.push(token);
    } else {
      throw new Error(`Route not found in the audit list: ${token}`);
    }
  }
  if (selected.length === 0) throw new Error("No routes selected.");
  return selected;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      await worker(items[current]);
    }
  });
  await Promise.all(runners);
}

function viewportHeight(width: number): number {
  if (width <= 400) return 844;
  if (width <= 768) return 1024;
  return 900;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const root = process.cwd();
  const outDir = path.resolve(root, options.out);
  const shotsDir = path.join(outDir, "shots");
  fs.mkdirSync(shotsDir, { recursive: true });
  for (const existing of fs.readdirSync(shotsDir)) {
    if (existing.endsWith(".png")) fs.rmSync(path.join(shotsDir, existing), { force: true });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-ui-audit-"));
  const workDb = path.join(tmpDir, "audit.db");
  copyDatabase(path.resolve(root, options.db), workDb);

  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  let server: ChildProcess | null = null;
  let browser: Browser | null = null;

  try {
    const env = serverEnv(port, workDb, tmpDir);
    if (!options.skipBuild || !fs.existsSync(path.join(root, ".next", "BUILD_ID"))) {
      console.log("[ui-audit] Building the production bundle…");
      const buildEnv: NodeJS.ProcessEnv = {
        ...env,
        DATABASE_PATH: path.join(tmpDir, "build.db"),
        SYSTEM_DATABASE_PATH: path.join(tmpDir, "build.system.db"),
        USERS_DIR: path.join(tmpDir, "build-users"),
        BACKUP_DIR: path.join(tmpDir, "build-backups"),
      };
      delete buildEnv.PORT;
      const result = spawnSync(process.execPath, [nextBin, "build"], {
        cwd: root,
        env: buildEnv,
        stdio: "inherit",
      });
      if (result.status !== 0) {
        throw new Error(`next build failed with exit code ${result.status ?? "unknown"}`);
      }
    }

    const logs: string[] = [];
    console.log(`[ui-audit] Starting production server on ${baseUrl}…`);
    server = spawn(process.execPath, [nextBin, "start", "-p", String(port)], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    server.stdout?.on("data", (chunk: Buffer) => {
      logs.push(chunk.toString());
      if (logs.length > 400) logs.splice(0, logs.length - 400);
    });
    server.stderr?.on("data", (chunk: Buffer) => {
      logs.push(chunk.toString());
      if (logs.length > 400) logs.splice(0, logs.length - 400);
    });
    await waitForServer(baseUrl, server, logs);

    prepareDatabase(workDb);

    browser = await chromium.launch({ channel: "chrome", headless: true });
    const loginContext = await browser.newContext({ baseURL: baseUrl });
    const loginResponse = await loginContext.request.post("/api/auth/test-login", {
      data: { email: AUDIT_EMAIL, secret: E2E_TEST_LOGIN_SECRET, name: "Audit Owner" },
    });
    if (!loginResponse.ok()) {
      throw new Error(
        `test-login failed with ${loginResponse.status()}: ${await loginResponse.text()}`,
      );
    }
    const authState = await loginContext.storageState();
    await loginContext.close();

    if (options.states) {
      console.log(
        `[ui-audit] Auditing interactive states × ${options.widths.join(",")}px × ${options.themes.join(",")} theme(s)`,
      );
      const stateResult = await runStatesAudit({
        browser,
        baseUrl,
        outDir,
        shotsDir,
        workDb,
        usersDir: path.join(tmpDir, "audit-users"),
        authState,
        widths: options.widths,
        themes: options.themes,
        concurrency: options.concurrency,
      });
      const summary = writeAuditOutput({
        outDir,
        dbPath: options.db,
        routes: stateResult.states,
        widths: options.widths,
        themes: options.themes,
        findings: stateResult.findings,
      });
      console.log(
        `[ui-audit] ${summary.total} findings across ${stateResult.states.length} states. Report: ${path.join(outDir, "REPORT.md")}`,
      );
      console.log("[ui-audit] By type: " + JSON.stringify(summary.byType));
      if (!options.skipSheets && stateResult.shots.length > 0) {
        const sheets = await buildStateSheets(browser, stateResult.shots, outDir);
        console.log(
          `[ui-audit] ${sheets.length} state contact sheets written to ${path.join(outDir, "sheets")}`,
        );
      }
      return;
    }

    const routes = selectRoutes(auditRoutes(workDb), options.routes);
    console.log(
      `[ui-audit] ${routes.length} routes × ${options.widths.join(",")}px × ${options.themes.join(",")} theme(s)`,
    );

    const findings: Finding[] = [];
    const sheetsShots: SheetShot[] = [];
    const combos: Array<{ theme: string; width: number }> = [];
    for (const theme of options.themes) {
      for (const width of options.widths) combos.push({ theme, width });
    }

    let completed = 0;
    const totalCombos = combos.length;
    await runWithConcurrency(combos, options.concurrency, async ({ theme, width }) => {
      const contextOptions = {
        baseURL: baseUrl,
        viewport: { width, height: viewportHeight(width) },
        reducedMotion: "reduce" as const,
      };
      const authContext: BrowserContext = await browser!.newContext({
        ...contextOptions,
        storageState: authState,
      });
      await authContext.addInitScript((value) => {
        try {
          window.localStorage.setItem("theme", value);
        } catch {
          // storage unavailable
        }
      }, theme);

      let unauthContext: BrowserContext | null = null;
      let unauthPage: Page | null = null;
      let unauthTracker: ReturnType<typeof trackPageErrors> | null = null;

      const authPage = await authContext.newPage();
      const authTracker = trackPageErrors(authPage);

      try {
        for (const route of routes) {
          let page = authPage;
          let tracker = authTracker;
          if (route.split("?")[0] === "/login") {
            if (!unauthContext) {
              unauthContext = await browser!.newContext({
                ...contextOptions,
                storageState: { cookies: [], origins: [] },
              });
              await unauthContext.addInitScript((value) => {
                try {
                  window.localStorage.setItem("theme", value);
                } catch {
                  // storage unavailable
                }
              }, theme);
              unauthPage = await unauthContext.newPage();
              unauthTracker = trackPageErrors(unauthPage);
            }
            page = unauthPage!;
            tracker = unauthTracker!;
          }

          tracker.clear();
          const draftFindings: FindingDraft[] = [];
          let status: number | null = null;
          let finalPath = route;
          try {
            const response = await page.goto(route, { waitUntil: "load", timeout: 30_000 });
            status = response?.status() ?? null;
            finalPath = `${new URL(page.url()).pathname}${new URL(page.url()).search}`;
          } catch (error) {
            draftFindings.push({
              type: "http-error",
              message: `Navigation failed: ${error instanceof Error ? error.message : String(error)}`,
              details: { route },
            });
          }
          await waitForRouteReady(page, theme);
          if (status !== null && status >= 400) {
            draftFindings.push({
              type: "http-error",
              message: `Route returned HTTP ${status}`,
              details: { status, finalPath },
            });
          }
          const checks = await runPageChecks(page, { route, width, theme });
          draftFindings.push(...checks);

          for (const message of new Set(tracker.consoleErrors)) {
            draftFindings.push({ type: "console-error", message });
          }
          for (const message of new Set(tracker.failedRequests)) {
            draftFindings.push({ type: "failed-request", message });
          }

          const slug = routeSlug(route);
          for (const draft of draftFindings) {
            findings.push({
              ...draft,
              route,
              routeSlug: slug,
              width,
              theme,
            });
          }

          const shotPath = path.join(shotsDir, `${theme}_${width}_${slug}.png`);
          try {
            await page.screenshot({ path: shotPath, fullPage: true, animations: "disabled" });
            sheetsShots.push({ route, routeSlug: slug, width, theme, file: shotPath });
          } catch (error) {
            console.warn(
              `[ui-audit] Screenshot failed for ${theme} ${width} ${route}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
      } finally {
        await authContext.close().catch(() => {});
        if (unauthContext) await unauthContext.close().catch(() => {});
        completed += 1;
        console.log(`[ui-audit] Finished ${completed}/${totalCombos} viewport/theme combos`);
      }
    });

    const routeIndex = new Map(routes.map((route, index) => [route, index]));
    const themeIndex = new Map(["light", "dark"].map((theme, index) => [theme, index]));
    findings.sort(
      (a, b) =>
        (routeIndex.get(a.route) ?? 999) - (routeIndex.get(b.route) ?? 999) ||
        a.width - b.width ||
        (themeIndex.get(a.theme) ?? 0) - (themeIndex.get(b.theme) ?? 0) ||
        a.type.localeCompare(b.type) ||
        a.message.localeCompare(b.message),
    );

    const summary = writeAuditOutput({
      outDir,
      dbPath: options.db,
      routes,
      widths: options.widths,
      themes: options.themes,
      findings,
    });
    console.log(
      `[ui-audit] ${summary.total} findings across ${routes.length} routes. Report: ${path.join(outDir, "REPORT.md")}`,
    );
    console.log("[ui-audit] By type: " + JSON.stringify(summary.byType));

    if (!options.skipSheets && sheetsShots.length > 0) {
      const sheets = await buildContactSheets(browser, sheetsShots, routes, outDir);
      console.log(`[ui-audit] ${sheets.length} contact sheets written to ${path.join(outDir, "sheets")}`);
    }
  } finally {
    await browser?.close().catch(() => {});
    await stopChild(server);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
