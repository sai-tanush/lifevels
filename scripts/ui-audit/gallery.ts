import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { routeSlug } from "./checks";

const SECTIONS = [
  "Sign in and onboarding",
  "Plan",
  "Life",
  "Money (accounts, spending, investments, import, alerts)",
  "Analytics",
  "Hunter System",
  "Settings and integrations",
  "Dialogs and states",
] as const;

type Section = (typeof SECTIONS)[number];

const SECTION_BY_SLUG: Record<string, Section> = {
  login: "Sign in and onboarding",
  welcome: "Sign in and onboarding",
  dashboard: "Plan",
  daily: "Plan",
  "daily-today": "Plan",
  calendar: "Plan",
  goals: "Plan",
  "goals-detail": "Plan",
  "goals-week": "Plan",
  tasks: "Plan",
  reviews: "Plan",
  "reviews-week": "Plan",
  vision: "Plan",
  hobbies: "Life",
  "hobbies-detail": "Life",
  body: "Life",
  learning: "Life",
  "learning-detail": "Life",
  "analytics-overview": "Analytics",
  "analytics-goals": "Analytics",
  "analytics-habits": "Analytics",
  "analytics-body": "Analytics",
  "analytics-learning": "Analytics",
  "analytics-finance": "Analytics",
  "analytics-gym": "Analytics",
  "analytics-mood": "Analytics",
  gym: "Hunter System",
  "gym-log": "Hunter System",
  "gym-quest": "Hunter System",
  "gym-records": "Hunter System",
  settings: "Settings and integrations",
  "settings-preferences": "Settings and integrations",
  "settings-areas": "Settings and integrations",
  "settings-notifications": "Settings and integrations",
  "settings-integrations": "Settings and integrations",
  "settings-data": "Settings and integrations",
  "settings-account": "Settings and integrations",
  finance: "Money (accounts, spending, investments, import, alerts)",
  "finance-alerts": "Money (accounts, spending, investments, import, alerts)",
  "finance-accounts": "Money (accounts, spending, investments, import, alerts)",
  "finance-accounts-detail": "Money (accounts, spending, investments, import, alerts)",
  "finance-budgets": "Money (accounts, spending, investments, import, alerts)",
  "finance-categories": "Money (accounts, spending, investments, import, alerts)",
  "finance-import": "Money (accounts, spending, investments, import, alerts)",
  "finance-import-bank": "Money (accounts, spending, investments, import, alerts)",
  "finance-import-cas": "Money (accounts, spending, investments, import, alerts)",
  "finance-investments": "Money (accounts, spending, investments, import, alerts)",
  "finance-investments-detail": "Money (accounts, spending, investments, import, alerts)",
  "finance-recurring": "Money (accounts, spending, investments, import, alerts)",
  "finance-savings": "Money (accounts, spending, investments, import, alerts)",
  "finance-spending": "Money (accounts, spending, investments, import, alerts)",
  "finance-transactions": "Money (accounts, spending, investments, import, alerts)",
};

const PAGE_CAPTIONS: Record<string, string> = {
  login: "Sign in",
  welcome: "First-run setup wizard",
  dashboard: "Dashboard: today, habits, year progress, goals, gym and finance",
  daily: "Today: the daily page entry point",
  "daily-today": "Today: top 3, quick add, habits, wins, mood and journal",
  calendar: "Calendar: the year, one square a day",
  goals: "Goals: year, quarter, month and week levels",
  "goals-detail": "Goal detail: progress, children and updates",
  "goals-week": "Weekly planning: goals and tasks for the week",
  tasks: "Tasks: today, upcoming, backlog and board views",
  reviews: "Reviews: weekly and monthly reflections",
  "reviews-week": "Weekly review: guided prompts with the week's numbers",
  vision: "Vision: theme and statements by area",
  hobbies: "Hobbies: trackers, streaks and quick log",
  "hobbies-detail": "Tracker detail: history, heatmap and settings",
  body: "Body: weight, measurements and targets",
  learning: "Learning: fields, items and study sessions",
  "learning-detail": "Learning field detail: items, notes and sessions",
  "analytics-overview": "Analytics: overview",
  "analytics-goals": "Analytics: goals",
  "analytics-habits": "Analytics: habits & hobbies",
  "analytics-body": "Analytics: body",
  "analytics-learning": "Analytics: learning",
  "analytics-finance": "Analytics: finance",
  "analytics-gym": "Analytics: gym",
  "analytics-mood": "Analytics: mood",
  gym: "Hunter System: status, quest and recent workouts",
  "gym-log": "Hunter System: workout logger and templates",
  "gym-quest": "Hunter System: daily quest board",
  "gym-records": "Hunter System: records, charts and achievements",
  settings: "Settings: preferences, areas and sections",
  "settings-preferences": "Settings: preferences, modes and product tours",
  "settings-areas": "Settings: life areas",
  "settings-notifications": "Settings: notifications and reminders",
  "settings-integrations": "Settings: integrations",
  "settings-data": "Settings: data and backups",
  "settings-account": "Settings: account, export and deletion",
  finance: "Finance overview: net worth, this month and activity",
  "finance-alerts": "Finance: alerts to review",
  "finance-accounts": "Finance: accounts",
  "finance-accounts-detail": "Finance: account detail, parts and activity",
  "finance-budgets": "Finance: budgets",
  "finance-categories": "Finance: categories and rules",
  "finance-import": "Finance: import bank CSV",
  "finance-import-bank": "Finance: import bank statement PDF",
  "finance-import-cas": "Finance: import mutual fund statement",
  "finance-investments": "Finance: investments",
  "finance-investments-detail": "Finance: investment detail and value history",
  "finance-recurring": "Finance: recurring entries and SIPs",
  "finance-savings": "Finance: savings goals",
  "finance-spending": "Finance: spending",
  "finance-transactions": "Finance: transactions",
};

function pageSlug(route: string): string {
  const [pathname, query = ""] = route.split("?");
  if (pathname === "/login") return "login";
  if (pathname === "/welcome") return "welcome";
  if (pathname === "/dashboard") return "dashboard";
  if (pathname === "/daily") return "daily";
  if (pathname.startsWith("/daily/")) return "daily-today";
  if (pathname === "/calendar") return "calendar";
  if (pathname === "/goals") return "goals";
  if (pathname.startsWith("/goals/week")) return "goals-week";
  if (pathname.startsWith("/goals/")) return "goals-detail";
  if (pathname === "/tasks") return "tasks";
  if (pathname === "/reviews") return "reviews";
  if (pathname.startsWith("/reviews/")) return "reviews-week";
  if (pathname === "/vision") return "vision";
  if (pathname === "/hobbies") return "hobbies";
  if (pathname.startsWith("/hobbies/")) return "hobbies-detail";
  if (pathname === "/body") return "body";
  if (pathname === "/learning") return "learning";
  if (pathname.startsWith("/learning/")) return "learning-detail";
  if (pathname === "/analytics") {
    const tab = new URLSearchParams(query).get("tab");
    const tabs = ["overview", "goals", "habits", "body", "learning", "finance", "gym", "mood"];
    return `analytics-${tab && tabs.includes(tab) ? tab : "overview"}`;
  }
  if (pathname === "/gym") return "gym";
  if (pathname === "/gym/log") return "gym-log";
  if (pathname === "/gym/quest") return "gym-quest";
  if (pathname === "/gym/records") return "gym-records";
  if (pathname === "/settings") return "settings";
  if (pathname.startsWith("/settings/")) return `settings-${pathname.slice("/settings/".length)}`;
  if (pathname === "/finance") return "finance";
  if (pathname === "/finance/alerts") return "finance-alerts";
  if (pathname.startsWith("/finance/accounts/")) return "finance-accounts-detail";
  if (pathname === "/finance/accounts") return "finance-accounts";
  if (pathname === "/finance/budgets") return "finance-budgets";
  if (pathname === "/finance/categories") return "finance-categories";
  if (pathname === "/finance/import") {
    if (query.includes("tab=bank")) return "finance-import-bank";
    if (query.includes("tab=cas")) return "finance-import-cas";
    return "finance-import";
  }
  if (pathname.startsWith("/finance/investments/")) return "finance-investments-detail";
  if (pathname === "/finance/investments") return "finance-investments";
  if (pathname === "/finance/recurring") return "finance-recurring";
  if (pathname === "/finance/savings") return "finance-savings";
  if (pathname === "/finance/spending") return "finance-spending";
  if (pathname === "/finance/transactions") return "finance-transactions";
  return routeSlug(route);
}

type FeatureSpec = {
  name: string;
  caption: string;
  section: Section;
  file: string;
  dir?: "demo" | "empty";
  mobile?: boolean;
};

const FEATURES: FeatureSpec[] = [
  { name: "wizard-step-1", caption: "Setup wizard: step 1, welcome and timezone", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-1.png" },
  { name: "wizard-step-2", caption: "Setup wizard: step 2, life areas", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-2.png" },
  { name: "wizard-step-3", caption: "Setup wizard: step 3, year theme and goals", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-3.png" },
  { name: "wizard-step-4", caption: "Setup wizard: step 4, trackers and screen-time limits", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-4.png" },
  { name: "wizard-step-5", caption: "Setup wizard: step 5, accounts and budgets", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-5.png" },
  { name: "wizard-step-6", caption: "Setup wizard: step 6, Hunter System switch", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-6.png" },
  { name: "wizard-step-7", caption: "Setup wizard: step 7, summary", section: "Sign in and onboarding", file: "state_light_1280_wizard-step-7.png" },
  { name: "sample-data-banner", caption: "Sample data banner with Start fresh", section: "Sign in and onboarding", file: "state_light_390_sample-data-banner.png", mobile: true },
  { name: "start-fresh-dialog", caption: "Start fresh confirmation", section: "Sign in and onboarding", file: "state_light_390_start-fresh-dialog.png", mobile: true },
  { name: "tour-dashboard", caption: "Dashboard guided tour", section: "Dialogs and states", file: "state_light_390_tour-dashboard-390x844.png", mobile: true },
  { name: "tour-daily", caption: "Today guided tour", section: "Dialogs and states", file: "state_light_390_tour-daily-390x844.png", mobile: true },
  { name: "tour-goals", caption: "Goals guided tour", section: "Dialogs and states", file: "state_light_390_tour-goals-390x844.png", mobile: true },
  { name: "tour-finance", caption: "Finance guided tour", section: "Dialogs and states", file: "state_light_390_tour-finance-390x844.png", mobile: true },
  { name: "tour-gym", caption: "Gym guided tour", section: "Dialogs and states", file: "state_light_390_tour-gym-390x844.png", mobile: true },
  { name: "whats-new-dialog", caption: "What's new dialog", section: "Dialogs and states", file: "state_light_1280_whats-new-dialog.png" },
  { name: "command-palette", caption: "Command palette (⌘K)", section: "Dialogs and states", file: "state_light_1280_command-palette.png" },
  { name: "keyboard-shortcuts", caption: "Keyboard shortcuts (?)", section: "Dialogs and states", file: "state_light_1280_keyboard-shortcuts.png" },
  { name: "quick-add-task", caption: "Quick add: task", section: "Dialogs and states", file: "state_light_390_quick-add-task.png", mobile: true },
  { name: "quick-add-expense", caption: "Quick add: expense", section: "Dialogs and states", file: "state_light_390_quick-add-expense.png", mobile: true },
  { name: "new-goal", caption: "New goal sheet", section: "Dialogs and states", file: "state_light_390_new-goal-dialog.png", mobile: true },
  { name: "new-task", caption: "New task sheet", section: "Dialogs and states", file: "state_light_390_new-task-dialog.png", mobile: true },
  { name: "new-tracker", caption: "New tracker sheet", section: "Dialogs and states", file: "state_light_390_new-tracker-dialog.png", mobile: true },
  { name: "screen-time-log", caption: "Log today's screen time sheet", section: "Dialogs and states", file: "state_light_390_screen-time-log-sheet.png", mobile: true },
  { name: "add-account", caption: "Add account sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_add-account-dialog.png", mobile: true },
  { name: "add-part", caption: "Add part sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_add-part-dialog.png", mobile: true },
  { name: "move-money", caption: "Move money sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_move-money-dialog.png", mobile: true },
  { name: "add-investment", caption: "Add investment sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_add-investment-dialog.png", mobile: true },
  { name: "add-money", caption: "Add money to an investment sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_add-money-dialog.png", mobile: true },
  { name: "withdraw", caption: "Withdraw from an investment sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_withdraw-dialog.png", mobile: true },
  { name: "update-value", caption: "Update investment value sheet", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_update-value-dialog.png", mobile: true },
  { name: "delete-account-dialog", caption: "Delete account confirmation", section: "Dialogs and states", file: "state_light_390_delete-account-dialog.png", mobile: true },
  { name: "bank-import-preview", caption: "Bank statement preview with a duplicate and a transfer", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_bank-import-preview.png", mobile: true },
  { name: "cas-import-preview", caption: "Mutual fund statement (CAS) preview", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_cas-import-preview.png", mobile: true },
  { name: "alerts-inbox", caption: "Alerts to review inbox with seeded alerts", section: "Money (accounts, spending, investments, import, alerts)", file: "state_light_390_alerts-inbox.png", mobile: true },
  { name: "empty-goals", caption: "Empty analytics: goals", section: "Dialogs and states", file: "state_light_390_empty-goals.png", dir: "empty", mobile: true },
  { name: "empty-tasks", caption: "Empty analytics: tasks", section: "Dialogs and states", file: "state_light_390_empty-tasks.png", dir: "empty", mobile: true },
  { name: "empty-hobbies", caption: "Empty analytics: hobbies", section: "Dialogs and states", file: "state_light_390_empty-hobbies.png", dir: "empty", mobile: true },
  { name: "empty-finance", caption: "Empty analytics: finance", section: "Dialogs and states", file: "state_light_390_empty-analytics-finance.png", dir: "empty", mobile: true },
  { name: "empty-analytics", caption: "Empty analytics: overview", section: "Dialogs and states", file: "state_light_390_empty-analytics-overview.png", dir: "empty", mobile: true },
  { name: "empty-learning", caption: "Empty analytics: learning", section: "Dialogs and states", file: "state_light_390_empty-analytics-learning.png", dir: "empty", mobile: true },
  { name: "error-404", caption: "Not found page", section: "Dialogs and states", file: "state_light_390_error-404.png", mobile: true },
  { name: "error-session-ended", caption: "Session ended sign-in message", section: "Dialogs and states", file: "state_light_390_error-session-ended.png", mobile: true },
  { name: "error-offline", caption: "Offline page", section: "Dialogs and states", file: "state_light_390_error-offline.png", mobile: true },
  { name: "error-toast", caption: "Failed action error toast", section: "Dialogs and states", file: "state_light_390_error-toast.png", mobile: true },
];

type GalleryImage = {
  path: string;
  caption: string;
  markdownWidth: number;
  section: Section;
  order: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function imageData(file: string): string {
  return `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
}

function pageHtml(options: {
  route: string;
  label: string;
  laptopFile: string;
  phoneFile: string;
}): string {
  const slug = escapeHtml(options.route);
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ecebe8; }
  body { padding: 14px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #37352f; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin: 0 2px 10px; }
  .head h1 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
  .head .meta { display: flex; gap: 22px; font-size: 11px; color: #6b6a66; }
  .head .meta b { color: #37352f; }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) 350px; gap: 14px; align-items: start; }
  .panel { background: #fff; border: 1px solid #d9d8d4; border-radius: 6px; overflow: hidden; }
  .panel .cap { padding: 5px 8px; font-size: 11px; font-weight: 600; color: #6b6a66; background: #f7f7f5; border-bottom: 1px solid #e5e4e0; }
  .panel img { display: block; width: 100%; height: auto; }
</style></head>
<body>
  <div class="head">
    <h1>${escapeHtml(options.label)}</h1>
    <div class="meta"><span><b>Laptop</b> ${slug}</span><span><b>Phone</b> ${slug}</span></div>
  </div>
  <div class="grid">
    <div class="panel"><div class="cap">Laptop · 1280px</div><img src="${imageData(options.laptopFile)}" alt=""></div>
    <div class="panel"><div class="cap">Phone · 390px</div><img src="${imageData(options.phoneFile)}" alt=""></div>
  </div>
</body></html>`;
}

function featureHtml(file: string): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ecebe8; }
  img { display: block; width: 100%; height: auto; }
</style></head><body><img src="${imageData(file)}" alt=""></body></html>`;
}

async function main(): Promise<void> {
  const root = process.cwd();
  const argv = process.argv.slice(2);
  const argValue = (flag: string, fallback: string): string => {
    const index = argv.indexOf(flag);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  const demoDir = path.resolve(root, argValue("--demo", "data/ui-audit/demo"));
  const statesDir = path.resolve(root, argValue("--states", "data/ui-audit/states-demo"));
  const emptyStatesDir = path.resolve(root, argValue("--empty-states", "data/ui-audit/states-empty"));
  const outDir = path.resolve(root, argValue("--out", "docs/reports/screenshots"));
  const mdPath = path.resolve(root, argValue("--md", "docs/reports/SCREENSHOTS.md"));

  const findingsPath = path.join(demoDir, "findings.json");
  if (!fs.existsSync(findingsPath)) {
    throw new Error(`Missing demo audit findings at ${findingsPath}. Run npm run ui:audit first.`);
  }
  const audit = JSON.parse(fs.readFileSync(findingsPath, "utf8")) as { routes: string[] };

  fs.rmSync(outDir, { recursive: true, force: true });
  const pagesDir = path.join(outDir, "pages");
  const featuresDir = path.join(outDir, "features");
  fs.mkdirSync(pagesDir, { recursive: true });
  fs.mkdirSync(featuresDir, { recursive: true });

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1240, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const images: GalleryImage[] = [];
  try {
    // Pages: one side-by-side image per audited route (light; Hunter uses dark).
    for (let index = 0; index < audit.routes.length; index += 1) {
      const route = audit.routes[index];
      const slug = pageSlug(route);
      const theme = route.startsWith("/gym") ? "dark" : "light";
      const originalSlug = routeSlug(route);
      const laptopFile = path.join(demoDir, "shots", `${theme}_1280_${originalSlug}.png`);
      const phoneFile = path.join(demoDir, "shots", `${theme}_390_${originalSlug}.png`);
      if (!fs.existsSync(laptopFile) || !fs.existsSync(phoneFile)) {
        console.warn(`[gallery] Missing screenshots for ${route} (${slug}); skipping.`);
        continue;
      }
      await page.setViewportSize({ width: 1240, height: 900 });
      await page.setContent(
        pageHtml({
          route,
          label: PAGE_CAPTIONS[slug] ?? slug,
          laptopFile,
          phoneFile,
        }),
        { waitUntil: "load" },
      );
      await page.waitForFunction(() =>
        Array.from(document.images).every((image) => image.complete),
      );
      const pageHeight = await page.evaluate(() => Math.ceil(document.body.scrollHeight));
      if (pageHeight > 0) await page.setViewportSize({ width: 1240, height: pageHeight });
      const outFile = path.join(pagesDir, `${slug}.jpg`);
      await page.screenshot({ path: outFile, type: "jpeg", quality: 72, fullPage: true });
      images.push({
        path: `screenshots/pages/${slug}.jpg`,
        caption: PAGE_CAPTIONS[slug] ?? slug,
        markdownWidth: 900,
        section: SECTION_BY_SLUG[slug] ?? "Plan",
        order: index,
      });
    }

    // Dark sample pages (composed side by side like pages).
    const darkSamples: Array<{ slug: string; caption: string; section: Section; route: string }> = [
      { slug: "dark-dashboard", caption: "Dark mode: dashboard", section: "Plan", route: "/dashboard" },
      { slug: "dark-finance", caption: "Dark mode: finance", section: "Money (accounts, spending, investments, import, alerts)", route: "/finance" },
      { slug: "dark-settings", caption: "Dark mode: settings", section: "Settings and integrations", route: "/settings" },
    ];
    for (const sample of darkSamples) {
      const originalSlug = routeSlug(sample.route);
      const laptopFile = path.join(demoDir, "shots", `dark_1280_${originalSlug}.png`);
      const phoneFile = path.join(demoDir, "shots", `dark_390_${originalSlug}.png`);
      if (!fs.existsSync(laptopFile) || !fs.existsSync(phoneFile)) {
        console.warn(`[gallery] Missing dark screenshots for ${sample.route}; skipping.`);
        continue;
      }
      await page.setViewportSize({ width: 1240, height: 900 });
      await page.setContent(
        pageHtml({
          route: sample.route,
          label: sample.caption,
          laptopFile,
          phoneFile,
        }),
        { waitUntil: "load" },
      );
      await page.waitForFunction(() =>
        Array.from(document.images).every((image) => image.complete),
      );
      const sampleHeight = await page.evaluate(() => Math.ceil(document.body.scrollHeight));
      if (sampleHeight > 0) await page.setViewportSize({ width: 1240, height: sampleHeight });
      const outFile = path.join(featuresDir, `${sample.slug}.jpg`);
      await page.screenshot({ path: outFile, type: "jpeg", quality: 72, fullPage: true });
      images.push({
        path: `screenshots/features/${sample.slug}.jpg`,
        caption: sample.caption,
        markdownWidth: 900,
        section: sample.section,
        order: 1000 + images.length,
      });
    }

    // Feature and state images.
    for (const feature of FEATURES) {
      const sourceDir = feature.dir === "empty" ? emptyStatesDir : statesDir;
      const sourceFile = path.join(sourceDir, "shots", feature.file);
      if (!fs.existsSync(sourceFile)) {
        console.warn(`[gallery] Missing state screenshot ${sourceFile}; skipping ${feature.name}.`);
        continue;
      }
      const outFile = path.join(featuresDir, `${feature.name}.jpg`);
      if (feature.mobile) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.setContent(featureHtml(sourceFile), { waitUntil: "load" });
      } else {
        await page.setViewportSize({ width: 1000, height: 800 });
        await page.setContent(featureHtml(sourceFile), { waitUntil: "load" });
      }
      await page.waitForFunction(() =>
        Array.from(document.images).every((image) => image.complete),
      );
      const featureHeight = await page.evaluate(() => {
        const image = document.querySelector("img");
        return image ? Math.ceil(image.getBoundingClientRect().height) : 0;
      });
      const featureWidth = feature.mobile ? 390 : 1000;
      if (featureHeight > 0) {
        await page.setViewportSize({ width: featureWidth, height: featureHeight });
      }
      await page.screenshot({ path: outFile, type: "jpeg", quality: 72, fullPage: true });
      images.push({
        path: `screenshots/features/${feature.name}.jpg`,
        caption: feature.caption,
        markdownWidth: feature.mobile ? 420 : 820,
        section: feature.section,
        order: 2000 + images.length,
      });
    }
  } finally {
    await browser.close();
  }

  const lines: string[] = [];
  lines.push("# Lifevels screenshots");
  lines.push("");
  lines.push(
    "Final build screenshots captured from the production build with the demo data set. Life OS pages are shown in light mode, the Hunter System and a few sample pages in dark mode. Pages show laptop (1280px) and phone (390px) side by side.",
  );
  lines.push("");
  for (const section of SECTIONS) {
    const sectionImages = images
      .filter((image) => image.section === section)
      .sort((a, b) => a.order - b.order);
    if (sectionImages.length === 0) continue;
    lines.push(`## ${section}`);
    lines.push("");
    lines.push(
      `<details><summary><b>${section}</b> (${sectionImages.length})</summary>`,
    );
    lines.push("");
    for (const image of sectionImages) {
      lines.push(`#### ${image.caption}`);
      lines.push(
        `<img src="${image.path}" width="${image.markdownWidth}" alt="${image.caption.replace(/"/g, "&quot;")}">`,
      );
      lines.push("");
    }
    lines.push("</details>");
    lines.push("");
  }
  fs.writeFileSync(mdPath, `${lines.join("\n")}\n`);

  let totalBytes = 0;
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else totalBytes += fs.statSync(full).size;
    }
  };
  walk(outDir);
  console.log(
    `[gallery] ${images.length} images written to ${path.relative(root, outDir)} (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
