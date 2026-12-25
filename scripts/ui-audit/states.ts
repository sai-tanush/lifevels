import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import PDFDocument from "pdfkit";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "@playwright/test";
import {
  captureScreenshot,
  runPageChecks,
  trackPageErrors,
  type Finding,
  type FindingDraft,
} from "./checks";
import type { SheetShot } from "./sheets";

const E2E_TEST_LOGIN_SECRET = "ui-audit-test-login-secret-0123456789";
const CHANGELOG_VERSION = "2026.12";
let freshCounter = 0;

type StateSession = {
  context: BrowserContext;
  page: Page;
  tracker: ReturnType<typeof trackPageErrors>;
  userId?: string;
  email?: string;
};

export type StatesInput = {
  browser: Browser;
  baseUrl: string;
  outDir: string;
  shotsDir: string;
  workDb: string;
  usersDir: string;
  authState: Awaited<ReturnType<BrowserContext["storageState"]>>;
  widths: number[];
  themes: string[];
  concurrency: number;
};

export type StatesResult = {
  states: string[];
  findings: Finding[];
  shots: SheetShot[];
};

type StateCheckOptions = {
  fullPage?: boolean;
  tourTarget?: string;
  expectSkeleton?: boolean;
  expectToast?: boolean;
  expectText?: string;
};

const BANK_LINES = [
  "HDFC Bank Limited",
  "Statement of Account",
  "Synthetic Audit Account Holder",
  "Account No : 50100XXXXX4321",
  "Statement From : 01/11/2026 To : 30/11/2026",
  "Opening Balance: 50,000.00",
  "Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance",
  "02/11/26 UPI-SWIGGY-swiggy@icici-1234567890 00000000000000 02/11/26 250.00 0.00 49,750.00",
  "05/11/26 NEFT-CRIDIC0000123-SYNTHETIC LABS SALARY-REF001 00000000000000 05/11/26 0.00 25,000.00 74,750.00",
  "08/11/26 UPI-UBER-uber@axis-9988776655 00000000000000 08/11/26 320.00 0.00 74,430.00",
  "10/11/26 IMPS-SELF TRANSFER TO 9876-REF7788 00000000000000 10/11/26 5,000.00 0.00 69,430.00",
  "Closing Balance: 69,430.00",
];

function casLines(): string[] {
  const folio = "20000101 / 01";
  const schemeA = "Synthetic Audit Equity Fund - Direct Plan - Growth";
  const schemeB = "Synthetic Audit Liquid Fund - Direct Plan - Growth";
  return [
    "Synthetic Mutual Fund",
    "Consolidated Account Statement as on 31-Mar-2025",
    "Investor Name: Synthetic Audit Investor",
    "Email Id: synthetic.audit@example.test",
    "Mobile: 9000000003",
    "PAN: SYNTH0003C",
    "KYC Status: OK",
    `Folio No: ${folio}`,
    schemeA,
    "ISIN: INF000E04001",
    "AMFI: 900001",
    "Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance",
    "05-Jan-2025 Purchase 5,000.00 20.000 250.00 20.000",
    "05-Feb-2025 SIP Purchase 2,500.00 10.000 250.00 30.000",
    "10-Mar-2025 Redemption 1,000.00 4.000 250.00 26.000",
    "Closing Unit Balance: 26.000",
    "NAV as on 31-Mar-2025: Rs. 260.0000",
    "Market Value: Rs. 6,760.00",
    schemeB,
    "ISIN: INF000E04002",
    "AMFI: 900002",
    "Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance",
    "12-Jan-2025 Purchase 10,000.00 50.000 200.00 50.000",
    "Closing Unit Balance: 50.000",
    "NAV as on 31-Mar-2025: Rs. 210.0000",
    "Market Value: Rs. 10,500.00",
  ];
}

async function makePdf(lines: string[], password: string): Promise<Buffer> {
  const document = new PDFDocument({
    size: [900, 1200],
    margin: 24,
    userPassword: password,
    ownerPassword: `${password}-owner`,
  });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.fontSize(9);
  for (const line of lines) document.text(line);
  document.end();
  return finished;
}

function prepareStateData(dbPath: string, hasData: boolean): void {
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    if (!hasData) {
      sqlite.prepare("delete from tracker_logs").run();
      sqlite.prepare("delete from trackers").run();
      return;
    }
    const screenTime = [
      { name: "YouTube", icon: "laptop", kind: "duration", unit: "min", target: 60, direction: "at_most" },
      { name: "Instagram", icon: "camera", kind: "duration", unit: "min", target: 45, direction: "at_most" },
      { name: "Shorts & Reels", icon: "gamepad", kind: "count", unit: "videos", target: 30, direction: "at_most" },
    ];
    const insertTracker = sqlite.prepare(
      "insert or ignore into trackers (id, name, icon, kind, unit, target_value, target_period, target_direction, active, sort_order) values (?, ?, ?, ?, ?, ?, 'day', ?, 1, ?)",
    );
    let order = 50;
    for (const item of screenTime) {
      insertTracker.run(
        randomUUID(),
        item.name,
        item.icon,
        item.kind,
        item.unit,
        item.target,
        item.direction,
        order,
      );
      order += 1;
    }
    const insertAccount = sqlite.prepare(
      `insert or ignore into fin_accounts
        (id, name, type, institution, last4, opening_balance_paise, opening_date, color, archived, sort_order)
       values (?, ?, 'savings', 'Synthetic Bank', ?, ?, '2026-11-01', ?, 0, ?)`,
    );
    insertAccount.run("audit-bank-hdfc", "Audit HDFC Savings", "4321", 5_000_000, "blue", 90);
    insertAccount.run("audit-bank-sbi", "Audit SBI Savings", "9876", 100_000, "green", 91);

    const account = sqlite
      .prepare("select id from fin_accounts where archived = 0 order by sort_order limit 1")
      .get() as { id: string } | undefined;
    const food = sqlite.prepare("select id from fin_categories where name = 'Food' limit 1").get() as
      | { id: string }
      | undefined;
    sqlite.prepare("delete from alert_inbox where message_id like 'audit-state-%'").run();
    const insertAlert = sqlite.prepare(
      `insert into alert_inbox
        (id, message_id, received_at, txn_date, bank, sender, account_id, amount_paise, type, narration, reference, category_id, status)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    );
    const now = Date.now();
    insertAlert.run(
      randomUUID(),
      "audit-state-1",
      now - 60_000,
      "2026-12-20",
      "hdfc",
      "alerts@hdfcbank.net",
      account?.id ?? null,
      45_000,
      "expense",
      "UPI-SWIGGY-synthetic@upi · Synthetic lunch",
      "AUDIT-STATE-1",
      food?.id ?? null,
    );
    insertAlert.run(
      randomUUID(),
      "audit-state-2",
      now - 120_000,
      "2026-12-19",
      "sbi",
      "alerts@sbi.co.in",
      account?.id ?? null,
      250_000,
      "income",
      "UPI-REFUND-synthetic@upi · Synthetic refund",
      "AUDIT-STATE-2",
      null,
    );
    insertAlert.run(
      randomUUID(),
      "audit-state-3",
      now - 180_000,
      null,
      null,
      "alerts@example-bank.test",
      null,
      null,
      null,
      "Synthetic unreadable bank alert",
      null,
      null,
    );
  } finally {
    sqlite.close();
  }
}

function datasetHasData(dbPath: string): boolean {
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    const goals = (sqlite.prepare("select count(*) as c from goals").get() as { c: number }).c;
    const accounts = (
      sqlite.prepare("select count(*) as c from fin_accounts").get() as { c: number }
    ).c;
    return goals > 0 || accounts > 0;
  } catch {
    return false;
  } finally {
    sqlite.close();
  }
}

async function openSession(
  browser: Browser,
  baseUrl: string,
  theme: string,
  width: number,
  storageState?: BrowserContextOptions["storageState"],
): Promise<StateSession> {
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport: { width, height: width >= 1024 ? 900 : 844 },
    reducedMotion: "reduce",
    colorScheme: theme === "dark" ? "dark" : "light",
    storageState,
  });
  await context.addInitScript((value) => {
    try {
      window.localStorage.setItem("theme", value);
    } catch {
      // storage unavailable
    }
  }, theme);
  const page = await context.newPage();
  const tracker = trackPageErrors(page);
  return { context, page, tracker };
}

async function openFreshSession(
  browser: Browser,
  baseUrl: string,
  theme: string,
  width: number,
): Promise<StateSession> {
  const session = await openSession(browser, baseUrl, theme, width, {
    cookies: [],
    origins: [],
  });
  freshCounter += 1;
  const email = `state-${theme}-${width}-${Date.now().toString(36)}-${freshCounter}@example.com`;
  const response = await session.context.request.post("/api/auth/test-login", {
    data: { email, secret: E2E_TEST_LOGIN_SECRET, name: "Audit Member" },
  });
  if (!response.ok()) {
    throw new Error(`test-login failed for ${email}: ${response.status()}`);
  }
  const body = (await response.json()) as { user: { id: string } };
  session.userId = body.user.id;
  session.email = email;
  return session;
}

async function prepareFreshUserDb(
  session: StateSession,
  usersDir: string,
  mode: "skip" | "whatsnew",
): Promise<void> {
  if (!session.userId) throw new Error("Fresh session has no user id.");
  const init = await session.context.request.get("/api/export/json");
  if (init.status() !== 200) throw new Error("Could not initialize fresh user database.");
  const dbPath = path.join(usersDir, `${session.userId}.db`);
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const upsert = sqlite.prepare(
      "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
    );
    const now = Date.now();
    if (mode === "skip") {
      upsert.run("onboarding.status", "skipped", now);
      upsert.run("whatsnew.seen_version", CHANGELOG_VERSION, now);
      for (const id of ["dashboard", "daily", "goals", "finance", "gym"]) {
        upsert.run(`tour.${id}.seen`, "1", now);
      }
    } else {
      upsert.run("onboarding.status", "completed", now);
      sqlite.prepare("delete from settings where key = 'whatsnew.seen_version'").run();
      for (const id of ["dashboard", "daily", "goals", "finance", "gym"]) {
        upsert.run(`tour.${id}.seen`, "1", now);
      }
    }
  } finally {
    sqlite.close();
  }
}

async function settleState(page: Page, theme: string): Promise<void> {
  await page
    .evaluate(async () => {
      if (document.fonts?.ready) await document.fonts.ready;
    })
    .catch(() => {});
  await page
    .waitForFunction(
      (expectedDark) => document.documentElement.classList.contains("dark") === expectedDark,
      theme === "dark",
      { timeout: 1200 },
    )
    .catch(() => {});
  await page.waitForTimeout(220);
}

async function collectStateExtras(
  page: Page,
  width: number,
  options: StateCheckOptions,
): Promise<FindingDraft[]> {
  return page.evaluate(
    ({ viewportWidth, opts }) => {
      type Draft = {
        type: FindingDraft["type"];
        message: string;
        details?: Record<string, unknown>;
      };
      const out: Draft[] = [];
      const isVisible = (el: Element) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1;
      };
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(isVisible);
      for (const dialog of dialogs) {
        const labelledBy = dialog.getAttribute("aria-labelledby");
        const labelText = labelledBy
          ? labelledBy
              .split(/\s+/)
              .map((id) => document.getElementById(id)?.textContent ?? "")
              .join(" ")
              .trim()
          : "";
        const name =
          dialog.getAttribute("aria-label")?.trim() ||
          labelText ||
          (dialog.querySelector("h1,h2,h3")?.textContent ?? "").trim();
        if (!name) {
          out.push({
            type: "state",
            message: "Open dialog has no accessible name",
            details: { html: dialog.outerHTML.slice(0, 240) },
          });
        }
        const active = document.activeElement;
        if (!active || !dialog.contains(active)) {
          out.push({
            type: "focus",
            message: "Focus is not inside the open dialog",
            details: { active: active?.tagName ?? null },
          });
        }
        const rect = dialog.getBoundingClientRect();
        if (
          rect.left < -1 ||
          rect.top < -1 ||
          rect.right > window.innerWidth + 1 ||
          rect.bottom > window.innerHeight + 1
        ) {
          out.push({
            type: "overflow",
            message: `Dialog extends beyond the viewport (${Math.round(rect.width)}×${Math.round(rect.height)})`,
            details: {
              left: Math.round(rect.left),
              top: Math.round(rect.top),
              right: Math.round(rect.right),
              bottom: Math.round(rect.bottom),
              innerWidth: window.innerWidth,
              innerHeight: window.innerHeight,
            },
          });
        }
      }

      if (opts.tourTarget) {
        const popover = document.querySelector(".driver-popover.lifevels-tour-popover");
        if (!popover || !isVisible(popover)) {
          out.push({
            type: "state",
            message: "Tour popover is not visible",
            details: { target: opts.tourTarget },
          });
        } else {
          const pr = popover.getBoundingClientRect();
          if (
            pr.top < 1 ||
            pr.left < 1 ||
            pr.bottom > window.innerHeight - 1 ||
            pr.right > window.innerWidth - 1
          ) {
            out.push({
              type: "overlap",
              message: "Tour popover extends outside the visible viewport",
              details: {
                popover: {
                  top: Math.round(pr.top),
                  bottom: Math.round(pr.bottom),
                  left: Math.round(pr.left),
                  right: Math.round(pr.right),
                },
                viewport: { width: window.innerWidth, height: window.innerHeight },
              },
            });
          }
          const nav = document.querySelector('nav[aria-label="Primary"]');
          if (viewportWidth <= 768 && nav && isVisible(nav)) {
            const nr = nav.getBoundingClientRect();
            if (pr.bottom > nr.top + 1 && pr.top < nr.bottom - 1) {
              out.push({
                type: "overlap",
                message: "Tour popover overlaps the mobile bottom navigation",
                details: {
                  popover: {
                    top: Math.round(pr.top),
                    bottom: Math.round(pr.bottom),
                  },
                  nav: { top: Math.round(nr.top), bottom: Math.round(nr.bottom) },
                },
              });
            }
          }
          const target = document.querySelector(`[data-tour="${opts.tourTarget}"]`);
          if (target) {
            const interactive = Array.from(
              target.querySelectorAll(
                'a[href], button, input, select, textarea, [role="button"], [role="tab"]',
              ),
            ).filter(isVisible);
            const covered = interactive.find((el) => {
              const rect = el.getBoundingClientRect();
              return (
                rect.right > pr.left + 1 &&
                rect.left < pr.right - 1 &&
                rect.bottom > pr.top + 1 &&
                rect.top < pr.bottom - 1
              );
            });
            if (covered) {
              out.push({
                type: "overlap",
                message: `Tour popover covers an action inside its target: ${(covered.textContent ?? covered.getAttribute("aria-label") ?? covered.tagName).trim().slice(0, 40)}`,
                details: {
                  target: opts.tourTarget,
                  popover: {
                    top: Math.round(pr.top),
                    bottom: Math.round(pr.bottom),
                    left: Math.round(pr.left),
                    right: Math.round(pr.right),
                  },
                },
              });
            }
          }
        }
      }

      if (opts.expectSkeleton) {
        const skeletons = Array.from(document.querySelectorAll('[data-slot="skeleton"]')).filter(
          isVisible,
        );
        if (skeletons.length === 0) {
          out.push({ type: "state", message: "Loading skeleton is not visible" });
        }
      }
      if (opts.expectToast) {
        const toast = Array.from(document.querySelectorAll('[role="alert"]')).find(isVisible);
        if (!toast) {
          out.push({ type: "state", message: "Error toast is not visible" });
        }
      }
      if (opts.expectText) {
        if (!(document.body?.innerText ?? "").includes(opts.expectText)) {
          out.push({
            type: "state",
            message: `Expected text not found: ${opts.expectText}`,
          });
        }
      }
      return out;
    },
    { viewportWidth: width, opts: options },
  );
}

export async function runStatesAudit(input: StatesInput): Promise<StatesResult> {
  const hasData = datasetHasData(input.workDb);
  prepareStateData(input.workDb, hasData);
  fs.mkdirSync(input.shotsDir, { recursive: true });

  const findings: Finding[] = [];
  const shots: SheetShot[] = [];
  const states: string[] = [];
  const stateSeen = new Set<string>();

  if (hasData) {
    await seedDuplicateImportKey(input.browser, input.baseUrl, input.authState, input.workDb);
  }

  const firstAccount = queryFirstId(input.workDb, "select id from fin_accounts where id not like 'audit-bank-%' and archived = 0 order by sort_order limit 1")
    ?? "audit-bank-hdfc";
  const firstHolding = queryFirstId(input.workDb, "select id from inv_holdings limit 1");

  const recordState = (stateId: string, area: string) => {
    const key = `${area}:${stateId}`;
    if (!stateSeen.has(key)) {
      stateSeen.add(key);
      states.push(key);
    }
  };

  const combos: Array<{ theme: string; width: number }> = [];
  for (const theme of input.themes) {
    for (const width of input.widths) combos.push({ theme, width });
  }

  let comboIndex = 0;
  let totalFindings = 0;
  const runners = Array.from({ length: Math.min(input.concurrency, combos.length) }, async () => {
    while (true) {
      const current = combos[comboIndex];
      comboIndex += 1;
      if (!current) return;
      await runCombo(input, current.theme, current.width, {
        hasData,
        firstAccount,
        firstHolding,
        onFinding: (finding) => findings.push(finding),
        onShot: (shot) => shots.push(shot),
        onState: (stateId, area) => recordState(stateId, area),
      });
      totalFindings = findings.length;
      console.log(
        `[ui-audit] States ${current.theme}@${current.width}: ${totalFindings} findings so far`,
      );
    }
  });
  await Promise.all(runners);
  return { states, findings, shots };
}

function queryFirstId(dbPath: string, query: string): string | null {
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    const row = sqlite.prepare(query).get() as { id?: string } | undefined;
    return row?.id ?? null;
  } catch {
    return null;
  } finally {
    sqlite.close();
  }
}

async function seedDuplicateImportKey(
  browser: Browser,
  baseUrl: string,
  authState: Awaited<ReturnType<BrowserContext["storageState"]>>,
  dbPath: string,
): Promise<void> {
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
    storageState: authState,
  });
  const page = await context.newPage();
  try {
    await page.goto("/finance/import?tab=bank", { waitUntil: "load" });
    await page.getByRole("heading", { name: "Bank statement (PDF)", level: 2 }).waitFor();
    const select = page.getByLabel("Account");
    const options = await select.locator("option").allTextContents();
    const option = options.find((text) => text.includes("Audit HDFC Savings")) ?? options[0];
    if (option) await select.selectOption({ label: option });
    const pdf = await makePdf(BANK_LINES, "synthetic-bank-pass");
    await page.locator('input[type="file"]').setInputFiles({
      name: "synthetic-bank-statement.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    });
    await page.getByLabel("PDF password").fill("synthetic-bank-pass");
    const previewResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/finance/import/bank/preview") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Read statement" }).click();
    const response = await previewResponse;
    const payload = (await response.json()) as {
      ok?: boolean;
      data?: {
        preview?: {
          rows?: Array<{
            importKey: string;
            date: string;
            amountPaise: number;
            type: "income" | "expense";
            narration: string;
            categoryId: string | null;
          }>;
        };
      };
    };
    const row = payload.ok ? payload.data?.preview?.rows?.[0] : undefined;
    if (row) {
      const sqlite = new Database(dbPath);
      try {
        sqlite.pragma("busy_timeout = 5000");
        sqlite
          .prepare(
            `insert or ignore into transactions
              (id, date, amount_paise, type, category_id, account, account_id, note, import_key)
             values (?, ?, ?, ?, ?, ?, 'audit-bank-hdfc', ?, ?)`,
          )
          .run(
            randomUUID(),
            row.date,
            row.amountPaise,
            row.type,
            row.categoryId,
            "Audit HDFC Savings",
            row.narration,
            row.importKey,
          );
      } finally {
        sqlite.close();
      }
    }
  } finally {
    await context.close();
  }
}

type ComboContext = {
  hasData: boolean;
  firstAccount: string;
  firstHolding: string | null;
  onFinding: (finding: Finding) => void;
  onShot: (shot: SheetShot) => void;
  onState: (stateId: string, area: string) => void;
};

async function runCombo(
  input: StatesInput,
  theme: string,
  width: number,
  combo: ComboContext,
): Promise<void> {
  const { browser, baseUrl, usersDir } = input;
  const owner = await openSession(browser, baseUrl, theme, width, input.authState);

  const capture = async (
    session: StateSession,
    stateId: string,
    area: string,
    options: StateCheckOptions = {},
  ): Promise<void> => {
    await settleState(session.page, theme);
    const drafts: FindingDraft[] = await runPageChecks(session.page, {
      route: stateId,
      width,
      theme,
    });
    drafts.push(...(await collectStateExtras(session.page, width, options)));
    for (const message of new Set(session.tracker.consoleErrors)) {
      drafts.push({ type: "console-error", message });
    }
    for (const message of new Set(session.tracker.failedRequests)) {
      drafts.push({ type: "failed-request", message });
    }
    for (const draft of drafts) {
      combo.onFinding({ ...draft, route: stateId, routeSlug: stateId, width, theme });
    }
    combo.onState(stateId, area);
    const shotPath = path.join(input.shotsDir, `state_${theme}_${width}_${stateId}.png`);
    try {
      await captureScreenshot(session.page, shotPath, {
        fullPage: options.fullPage ?? true,
        maxHeight: 2400,
      });
      combo.onShot({
        route: `${area}:${stateId}`,
        routeSlug: stateId,
        area,
        state: true,
        width,
        theme,
        file: shotPath,
      });
    } catch (error) {
      combo.onFinding({
        type: "state",
        message: `Screenshot failed: ${error instanceof Error ? error.message : String(error)}`,
        route: stateId,
        routeSlug: stateId,
        width,
        theme,
      });
    }
    session.tracker.clear();
  };

  const recordFailure = (stateId: string, area: string, error: unknown) => {
    combo.onState(stateId, area);
    combo.onFinding({
      type: "state",
      message: `State failed: ${error instanceof Error ? error.message : String(error)}`,
      route: stateId,
      routeSlug: stateId,
      width,
      theme,
    });
    console.warn(
      `[ui-audit] State failed (${theme}@${width} ${stateId}): ${error instanceof Error ? error.message : String(error)}`,
    );
  };

  const goto = async (session: StateSession, route: string) => {
    session.tracker.clear();
    await session.page.goto(route, { waitUntil: "load", timeout: 30_000 });
  };

  const closeDialog = async (page: Page) => {
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(150);
  };

  // ---------------------------------------------------------------- tours
  if (combo.hasData) {
    const tours: Array<{ id: string; path: string; target: string }> = [
      { id: "dashboard", path: "/dashboard?tour=dashboard", target: "dashboard-today" },
      { id: "daily", path: "/daily?tour=daily", target: "daily-top3" },
      { id: "goals", path: "/goals?tour=goals", target: "goals-header" },
      { id: "finance", path: "/finance?tour=finance", target: "finance-nav" },
      { id: "gym", path: "/gym?tour=gym", target: "gym-status" },
    ];
    const runTour = async (tour: (typeof tours)[number], stateId: string) => {
      try {
        await goto(owner, tour.path);
        await owner.page
          .locator(".driver-popover.lifevels-tour-popover")
          .waitFor({ state: "visible", timeout: 8000 });
        await owner.page.waitForTimeout(250);
        await capture(owner, stateId, "tours", {
          fullPage: false,
          tourTarget: tour.target,
        });
        await owner.page
          .locator(".driver-popover-close-btn")
          .click({ timeout: 2000 })
          .catch(() => closeDialog(owner.page));
        await owner.page.waitForTimeout(150);
      } catch (error) {
        recordFailure(stateId, "tours", error);
      }
    };
    if (width <= 768) {
      const mobileWidth = Math.max(...input.widths.filter((item) => item <= 768));
      if (width === mobileWidth) {
        const phoneSizes = [
          { width: 390, height: 844 },
          { width: 390, height: 640 },
          { width: 360, height: 844 },
          { width: 360, height: 640 },
        ];
        try {
          for (const size of phoneSizes) {
            await owner.page.setViewportSize(size);
            for (const tour of tours) {
              await runTour(tour, `tour-${tour.id}-${size.width}x${size.height}`);
            }
          }
        } finally {
          await owner.page.setViewportSize({
            width,
            height: width >= 1024 ? 900 : 844,
          });
        }
      }
    } else {
      for (const tour of tours) {
        await runTour(tour, `tour-${tour.id}`);
      }
    }
  }

  // -------------------------------------------------------------- dialogs
  // command palette / keyboard shortcuts (owner, both datasets)
  try {
    await goto(owner, "/dashboard");
    await settleState(owner.page, theme);
    await owner.page.keyboard.press("Control+k");
    const dialog = owner.page.getByRole("dialog", { name: "Command menu" });
    await dialog.waitFor({ state: "visible", timeout: 5000 });
    await capture(owner, "command-palette", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("command-palette", "dialogs", error);
  }
  try {
    await goto(owner, "/dashboard");
    await settleState(owner.page, theme);
    await owner.page.keyboard.press("?");
    await owner.page
      .getByRole("dialog", { name: "Keyboard shortcuts" })
      .waitFor({ state: "visible", timeout: 5000 });
    await capture(owner, "keyboard-shortcuts", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("keyboard-shortcuts", "dialogs", error);
  }

  // quick add sheet (task, expense) via the mobile quick-add trigger (JS click at desktop)
  for (const variant of [
    { id: "quick-add-task", tile: "Task", title: "New task" },
    { id: "quick-add-expense", tile: "Expense", title: "New expense" },
  ]) {
    try {
      await goto(owner, "/dashboard");
      await settleState(owner.page, theme);
      const trigger = owner.page.locator('nav[aria-label="Primary"] button[aria-label="Quick add"]');
      if (width < 768) {
        await trigger.click();
      } else {
        await owner.page.evaluate(() => {
          const button = document.querySelector<HTMLButtonElement>(
            'nav[aria-label="Primary"] button[aria-label="Quick add"]',
          );
          button?.click();
        });
      }
      const dialog = owner.page.getByRole("dialog", { name: "Quick add" });
      await dialog.waitFor({ state: "visible", timeout: 5000 });
      await dialog.getByRole("button", { name: new RegExp(`^${variant.tile}`) }).first().click();
      await owner.page
        .getByRole("dialog", { name: variant.title })
        .waitFor({ state: "visible", timeout: 5000 });
      await capture(owner, variant.id, "dialogs", { fullPage: false });
      await closeDialog(owner.page);
    } catch (error) {
      recordFailure(variant.id, "dialogs", error);
    }
  }

  // new goal
  try {
    await goto(owner, "/goals");
    await owner.page.getByRole("button", { name: "New goal" }).first().click();
    await owner.page.getByRole("dialog", { name: "New goal" }).waitFor({ state: "visible" });
    await capture(owner, "new-goal-dialog", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("new-goal-dialog", "dialogs", error);
  }

  // new task
  try {
    await goto(owner, "/tasks");
    await owner.page.getByRole("button", { name: "New task" }).first().click();
    await owner.page.getByRole("dialog", { name: "New task" }).waitFor({ state: "visible" });
    await capture(owner, "new-task-dialog", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("new-task-dialog", "dialogs", error);
  }

  // new tracker
  try {
    await goto(owner, "/hobbies");
    await owner.page
      .getByRole("button", { name: /^(New tracker|Add a tracker)$/ })
      .first()
      .click();
    await owner.page.getByRole("dialog", { name: "New tracker" }).waitFor({ state: "visible" });
    await capture(owner, "new-tracker-dialog", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("new-tracker-dialog", "dialogs", error);
  }

  // screen time log sheet (demo only; screen-time trackers are seeded)
  if (combo.hasData) {
    try {
      await goto(owner, "/hobbies");
      await owner.page.getByRole("button", { name: "Log today's screen time" }).click();
      await owner.page
        .getByRole("dialog", { name: "Log today's screen time" })
        .waitFor({ state: "visible" });
      await capture(owner, "screen-time-log-sheet", "dialogs", { fullPage: false });
      await closeDialog(owner.page);
    } catch (error) {
      recordFailure("screen-time-log-sheet", "dialogs", error);
    }
  }

  // add account
  try {
    await goto(owner, "/finance/accounts");
    await owner.page.getByRole("button", { name: "Add account" }).first().click();
    await owner.page.getByRole("dialog", { name: "Add account" }).waitFor({ state: "visible" });
    await capture(owner, "add-account-dialog", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("add-account-dialog", "dialogs", error);
  }

  if (combo.hasData) {
    // add part / move money
    for (const item of [
      { id: "add-part-dialog", button: "Add part", dialog: "Add part" },
      { id: "move-money-dialog", button: "Move money", dialog: "Move money" },
    ]) {
      try {
        await goto(owner, `/finance/accounts/${combo.firstAccount}`);
        await owner.page.getByRole("button", { name: item.button }).first().click();
        await owner.page
          .getByRole("dialog", { name: item.dialog })
          .waitFor({ state: "visible" });
        await capture(owner, item.id, "dialogs", { fullPage: false });
        await closeDialog(owner.page);
      } catch (error) {
        recordFailure(item.id, "dialogs", error);
      }
    }
  }

  // add investment
  try {
    await goto(owner, "/finance/investments");
    await owner.page.getByRole("button", { name: "Add investment" }).first().click();
    await owner.page.getByRole("dialog", { name: "Add investment" }).waitFor({ state: "visible" });
    await capture(owner, "add-investment-dialog", "dialogs", { fullPage: false });
    await closeDialog(owner.page);
  } catch (error) {
    recordFailure("add-investment-dialog", "dialogs", error);
  }

  if (combo.hasData && combo.firstHolding) {
    for (const item of [
      { id: "add-money-dialog", button: "Add money", dialog: "Add money" },
      { id: "withdraw-dialog", button: "Withdraw", dialog: "Withdraw" },
      { id: "update-value-dialog", button: "Update value", dialog: "Update value" },
    ]) {
      try {
        await goto(owner, `/finance/investments/${combo.firstHolding}`);
        await owner.page.getByRole("button", { name: item.button, exact: true }).first().click();
        await owner.page
          .getByRole("dialog", { name: item.dialog })
          .waitFor({ state: "visible" });
        await capture(owner, item.id, "dialogs", { fullPage: false });
        await closeDialog(owner.page);
      } catch (error) {
        recordFailure(item.id, "dialogs", error);
      }
    }
  }

  // alerts inbox (demo only, seeded rows)
  if (combo.hasData) {
    try {
      await goto(owner, "/finance/alerts");
      await owner.page
        .getByRole("heading", { name: "Alerts to review", level: 1 })
        .waitFor({ state: "visible" });
      await capture(owner, "alerts-inbox", "dialogs", {
        fullPage: true,
        expectText: "Synthetic",
      });
    } catch (error) {
      recordFailure("alerts-inbox", "dialogs", error);
    }
  }

  // import previews (bank demo only; CAS both)
  if (combo.hasData) {
    try {
      await goto(owner, "/finance/import?tab=bank");
      const select = owner.page.getByLabel("Account");
      const options = await select.locator("option").allTextContents();
      const option = options.find((text) => text.includes("Audit HDFC Savings")) ?? options[0];
      if (option) await select.selectOption({ label: option });
      const pdf = await makePdf(BANK_LINES, "synthetic-bank-pass");
      await owner.page.locator('input[type="file"]').setInputFiles({
        name: "synthetic-bank-statement.pdf",
        mimeType: "application/pdf",
        buffer: pdf,
      });
      await owner.page.getByLabel("PDF password").fill("synthetic-bank-pass");
      await owner.page.getByRole("button", { name: "Read statement" }).click();
      await owner.page
        .getByRole("heading", { name: "Review statement" })
        .waitFor({ state: "visible", timeout: 15000 });
      await capture(owner, "bank-import-preview", "dialogs", { fullPage: true });
    } catch (error) {
      recordFailure("bank-import-preview", "dialogs", error);
    }
  }
  try {
    await goto(owner, "/finance/import?tab=cas");
    const pdf = await makePdf(casLines(), "synthetic-pass");
    await owner.page.locator('input[type="file"]').setInputFiles({
      name: "synthetic-cas.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    });
    await owner.page.getByLabel("PDF password").fill("synthetic-pass");
    await owner.page.getByRole("button", { name: "Read statement" }).click();
    await owner.page
      .getByRole("heading", { name: "Review statement" })
      .waitFor({ state: "visible", timeout: 15000 });
    await capture(owner, "cas-import-preview", "dialogs", { fullPage: true });
  } catch (error) {
    recordFailure("cas-import-preview", "dialogs", error);
  }

  // ------------------------------------------------------------- loading
  const loadingTargets = [
    { id: "loading-dashboard", path: "/dashboard", label: "Dashboard", heading: "Dashboard" },
    { id: "loading-finance", path: "/finance", label: "Finance", heading: "Finance" },
    { id: "loading-analytics", path: "/analytics", label: "Analytics", heading: "Analytics" },
  ];
  for (const target of loadingTargets) {
    const gateControl: { release: (() => void) | null } = { release: null };
    const gate = new Promise<void>((resolve) => {
      gateControl.release = resolve;
    });
    try {
      await goto(owner, "/calendar");
      await settleState(owner.page, theme);
      if (width < 768) {
        await owner.page.getByRole("button", { name: "More pages" }).click();
        await owner.page.waitForLoadState("networkidle").catch(() => {});
        await owner.page.waitForTimeout(400);
        await owner.page.keyboard.press("Escape");
        await owner.page.waitForTimeout(150);
      } else {
        await owner.page.waitForLoadState("networkidle").catch(() => {});
        await owner.page.waitForTimeout(400);
      }
      await owner.page.route("**/*", async (route) => {
        try {
          const url = new URL(route.request().url());
          if (url.pathname === target.path && route.request().method() === "GET") {
            await gate;
          }
          await route.continue();
        } catch {
          // route was cancelled by a navigation
        }
      });
      await owner.page.keyboard.press("Control+k");
      const palette = owner.page.getByRole("dialog", { name: "Command menu" });
      await palette.waitFor({ state: "visible", timeout: 5000 });
      await palette
        .getByRole("option", { name: new RegExp(`^${target.label}`) })
        .first()
        .click();
      await owner.page
        .locator('[data-slot="skeleton"]')
        .first()
        .waitFor({ state: "visible", timeout: 5000 });
      await capture(owner, target.id, "loading", {
        fullPage: false,
        expectSkeleton: true,
      });
      gateControl.release?.();
      gateControl.release = null;
      await owner.page
        .getByRole("heading", { name: target.heading, level: 1 })
        .waitFor({ state: "visible", timeout: 12000 })
        .catch(() => {});
      await owner.page.unroute("**/*");
    } catch (error) {
      gateControl.release?.();
      await owner.page.unroute("**/*").catch(() => {});
      recordFailure(target.id, "loading", error);
    }
  }

  // ------------------------------------------------------------- errors
  try {
    await goto(owner, "/does-not-exist-audit");
    owner.tracker.failedRequests.splice(0, owner.tracker.failedRequests.length);
    for (let i = owner.tracker.consoleErrors.length - 1; i >= 0; i -= 1) {
      if (owner.tracker.consoleErrors[i]?.includes("does-not-exist-audit")) {
        owner.tracker.consoleErrors.splice(i, 1);
      }
    }
    await capture(owner, "error-404", "errors", {
      fullPage: true,
      expectText: "could not be found",
    });
  } catch (error) {
    recordFailure("error-404", "errors", error);
  }

  const unauth = await openSession(browser, baseUrl, theme, width, {
    cookies: [],
    origins: [],
  });
  try {
    try {
      unauth.tracker.clear();
      await unauth.page.goto("/login?error=session_expired", { waitUntil: "load" });
      await capture(unauth, "error-session-ended", "errors", {
        fullPage: true,
        expectText: "Your session ended",
      });
    } catch (error) {
      recordFailure("error-session-ended", "errors", error);
    }
    try {
      await unauth.page.emulateMedia({ colorScheme: theme === "dark" ? "dark" : "light" });
      unauth.tracker.clear();
      await unauth.page.goto("/offline.html", { waitUntil: "load" });
      await capture(unauth, "error-offline", "errors", {
        fullPage: true,
        expectText: "Try again",
      });
    } catch (error) {
      recordFailure("error-offline", "errors", error);
    }
  } finally {
    await unauth.context.close().catch(() => {});
  }

  // failed Server Action toast (fresh user with a daily tracker)
  {
    const fresh = await openFreshSession(browser, baseUrl, theme, width);
    try {
      await prepareFreshUserDb(fresh, usersDir, "skip");
      await goto(fresh, "/hobbies");
      const input = fresh.page.locator('input[aria-label$="value for today"]').first();
      await input.fill("0");
      const form = input.locator("xpath=ancestor::form[1]");
      await form.getByRole("button", { name: "Log", exact: true }).click();
      await fresh.page
        .getByRole("alert")
        .filter({ hasText: /Enter a value greater than zero/ })
        .waitFor({ state: "visible", timeout: 5000 });
      await capture(fresh, "error-toast", "errors", {
        fullPage: false,
        expectToast: true,
        expectText: "Enter a value greater than zero",
      });
    } catch (error) {
      recordFailure("error-toast", "errors", error);
    } finally {
      await fresh.context.close().catch(() => {});
    }
  }

  // ------------------------------------------------------------- wizard
  {
    const fresh = await openFreshSession(browser, baseUrl, theme, width);
    try {
      fresh.tracker.clear();
      await fresh.page.goto("/dashboard", { waitUntil: "load" });
      await fresh.page.getByText("Step 1 of 7").waitFor({ state: "visible", timeout: 8000 });
      await capture(fresh, "wizard-step-1", "wizard", { fullPage: true });

      const next = async () => {
        fresh.tracker.clear();
        await fresh.page.getByRole("button", { name: "Next", exact: true }).click();
        await fresh.page.waitForTimeout(250);
      };

      await next();
      await fresh.page.getByText("Step 2 of 7").waitFor({ state: "visible" });
      await capture(fresh, "wizard-step-2", "wizard", { fullPage: true });
      await next();
      await fresh.page.getByText("Step 3 of 7").waitFor({ state: "visible" });
      await capture(fresh, "wizard-step-3", "wizard", { fullPage: true });
      await fresh.page.getByLabel("Theme for the year").fill("Make steady progress, quietly.");
      await fresh.page.getByRole("button", { name: "Read 18 books" }).click();
      await next();
      await fresh.page.getByText("Step 4 of 7").waitFor({ state: "visible" });
      await capture(fresh, "wizard-step-4", "wizard", { fullPage: true });
      await fresh.page.getByRole("button", { name: /Journaling/ }).click();
      await next();
      await fresh.page.getByText("Step 5 of 7").waitFor({ state: "visible" });
      await capture(fresh, "wizard-step-5", "wizard", { fullPage: true });
      await next();
      await fresh.page.getByText("Step 6 of 7").waitFor({ state: "visible" });
      await capture(fresh, "wizard-step-6", "wizard", { fullPage: true });
      await fresh.page.getByLabel("Player name").fill("AuditPlayer");
      await next();
      await fresh.page.getByText("Step 7 of 7").waitFor({ state: "visible" });
      await capture(fresh, "wizard-step-7", "wizard", { fullPage: true });
    } catch (error) {
      recordFailure("wizard", "wizard", error);
    } finally {
      await fresh.context.close().catch(() => {});
    }
  }

  // sample data banner + Start fresh dialog
  {
    const fresh = await openFreshSession(browser, baseUrl, theme, width);
    try {
      fresh.tracker.clear();
      await fresh.page.goto("/dashboard", { waitUntil: "load" });
      await fresh.page
        .getByRole("button", { name: "Explore with sample data first" })
        .click();
      await fresh.page.waitForURL(/\/dashboard$/, { timeout: 30000 });
      await fresh.page
        .getByText("You're viewing sample data.")
        .waitFor({ state: "visible", timeout: 15000 });
      await capture(fresh, "sample-data-banner", "wizard", { fullPage: true });
      fresh.tracker.clear();
      await fresh.page.getByRole("button", { name: "Start fresh" }).click();
      await fresh.page.getByRole("dialog", { name: "Start fresh" }).waitFor({ state: "visible" });
      await capture(fresh, "start-fresh-dialog", "wizard", { fullPage: false });
    } catch (error) {
      recordFailure("sample-data-banner", "wizard", error);
    } finally {
      await fresh.context.close().catch(() => {});
    }
  }

  // Skip setup confirmation if any (currently none; probe and capture if present)
  {
    const fresh = await openFreshSession(browser, baseUrl, theme, width);
    try {
      fresh.tracker.clear();
      await fresh.page.goto("/dashboard", { waitUntil: "load" });
      await fresh.page.getByRole("button", { name: "Skip setup" }).click();
      await fresh.page.waitForTimeout(500);
      const dialog = fresh.page.getByRole("dialog");
      if (await dialog.isVisible().catch(() => false)) {
        await capture(fresh, "wizard-skip-confirm", "wizard", { fullPage: false });
      }
    } catch {
      // no confirmation state
    } finally {
      await fresh.context.close().catch(() => {});
    }
  }

  // what's new dialog
  {
    const fresh = await openFreshSession(browser, baseUrl, theme, width);
    try {
      await prepareFreshUserDb(fresh, usersDir, "whatsnew");
      fresh.tracker.clear();
      await fresh.page.goto("/dashboard", { waitUntil: "load" });
      await fresh.page
        .getByRole("dialog")
        .filter({ hasText: "What's new in Lifevels" })
        .waitFor({ state: "visible", timeout: 8000 });
      await capture(fresh, "whats-new-dialog", "dialogs", { fullPage: false });
    } catch (error) {
      recordFailure("whats-new-dialog", "dialogs", error);
    } finally {
      await fresh.context.close().catch(() => {});
    }
  }

  // delete account confirmation
  {
    const fresh = await openFreshSession(browser, baseUrl, theme, width);
    try {
      await prepareFreshUserDb(fresh, usersDir, "skip");
      await goto(fresh, "/settings/account");
      await fresh.page.getByRole("button", { name: "Delete my account" }).click();
      await fresh.page
        .getByRole("dialog", { name: "Delete your account" })
        .waitFor({ state: "visible" });
      await capture(fresh, "delete-account-dialog", "dialogs", { fullPage: false });
    } catch (error) {
      recordFailure("delete-account-dialog", "dialogs", error);
    } finally {
      await fresh.context.close().catch(() => {});
    }
  }

  // -------------------------------------------------------------- empty states
  if (!combo.hasData) {
    const emptyRoutes: Array<{ id: string; route: string }> = [
      { id: "empty-goals", route: "/goals" },
      { id: "empty-tasks", route: "/tasks" },
      { id: "empty-tasks-upcoming", route: "/tasks?view=upcoming" },
      { id: "empty-tasks-backlog", route: "/tasks?view=backlog" },
      { id: "empty-tasks-board", route: "/tasks?view=board" },
      { id: "empty-hobbies", route: "/hobbies" },
      { id: "empty-finance-overview", route: "/finance" },
      { id: "empty-finance-transactions", route: "/finance/transactions" },
      { id: "empty-finance-spending", route: "/finance/spending" },
      { id: "empty-finance-accounts", route: "/finance/accounts" },
      { id: "empty-finance-investments", route: "/finance/investments" },
      { id: "empty-finance-budgets", route: "/finance/budgets" },
      { id: "empty-finance-savings", route: "/finance/savings" },
      { id: "empty-finance-recurring", route: "/finance/recurring" },
      { id: "empty-finance-categories", route: "/finance/categories" },
      { id: "empty-finance-import", route: "/finance/import" },
      { id: "empty-finance-import-bank", route: "/finance/import?tab=bank" },
      { id: "empty-finance-import-cas", route: "/finance/import?tab=cas" },
      { id: "empty-learning", route: "/learning" },
      { id: "empty-reviews", route: "/reviews" },
      { id: "empty-analytics-overview", route: "/analytics" },
      { id: "empty-analytics-goals", route: "/analytics?tab=goals" },
      { id: "empty-analytics-habits", route: "/analytics?tab=habits" },
      { id: "empty-analytics-body", route: "/analytics?tab=body" },
      { id: "empty-analytics-learning", route: "/analytics?tab=learning" },
      { id: "empty-analytics-finance", route: "/analytics?tab=finance" },
      { id: "empty-analytics-gym", route: "/analytics?tab=gym" },
      { id: "empty-analytics-mood", route: "/analytics?tab=mood" },
    ];
    for (const item of emptyRoutes) {
      try {
        await goto(owner, item.route);
        await capture(owner, item.id, "empty", { fullPage: true });
      } catch (error) {
        recordFailure(item.id, "empty", error);
      }
    }
  }

  await owner.context.close().catch(() => {});
}
