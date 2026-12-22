import { randomUUID } from "node:crypto";
import path from "node:path";
import Database from "better-sqlite3";
import { addDays, todayISO } from "../src/lib/dates";

export type RouteIds = {
  goalId: string;
  trackerId: string;
  learningFieldId: string;
  accountId: string;
  holdingId: string;
};

function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function resolveDbPath(dbPath?: string): string {
  const raw = dbPath?.trim() || process.env.DATABASE_PATH?.trim() || "./data/e2e.db";
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

export function resolveRouteIds(dbPath?: string): RouteIds {
  const sqlite = new Database(resolveDbPath(dbPath));
  try {
    sqlite.pragma("busy_timeout = 5000");
    let goal = sqlite.prepare("select id from goals limit 1").get() as { id: string } | undefined;
    if (!goal) {
      const id = randomUUID();
      const title = uniqueName("Route sweep goal");
      const year = todayISO().slice(0, 4);
      sqlite
        .prepare(
          "insert into goals (id, title, level, period_start, period_end) values (?, ?, 'year', ?, ?)",
        )
        .run(id, title, `${year}-01-01`, `${year}-12-31`);
      goal = { id };
    }

    let tracker = sqlite.prepare("select id from trackers limit 1").get() as
      { id: string } | undefined;
    if (!tracker) {
      const id = randomUUID();
      sqlite
        .prepare("insert into trackers (id, name, kind) values (?, ?, 'bool')")
        .run(id, uniqueName("Route sweep tracker"));
      tracker = { id };
    }

    let field = sqlite.prepare("select id from learning_fields limit 1").get() as
      { id: string } | undefined;
    if (!field) {
      const id = randomUUID();
      sqlite
        .prepare("insert into learning_fields (id, name) values (?, ?)")
        .run(id, uniqueName("Route sweep field"));
      field = { id };
    }

    let account = sqlite.prepare("select id from fin_accounts limit 1").get() as
      { id: string } | undefined;
    if (!account) {
      const id = randomUUID();
      sqlite
        .prepare("insert into fin_accounts (id, name, opening_date) values (?, ?, ?)")
        .run(id, uniqueName("Route sweep account"), todayISO());
      account = { id };
    }

    let holding = sqlite.prepare("select id from inv_holdings limit 1").get() as
      { id: string } | undefined;
    if (!holding) {
      const id = randomUUID();
      sqlite
        .prepare("insert into inv_holdings (id, name) values (?, ?)")
        .run(id, uniqueName("Route sweep holding"));
      holding = { id };
    }

    return {
      goalId: goal.id,
      trackerId: tracker.id,
      learningFieldId: field.id,
      accountId: account.id,
      holdingId: holding.id,
    };
  } finally {
    sqlite.close();
  }
}

export function weekStartFor(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  return addDays(iso, -offset);
}

export function allRoutes(dbPath?: string): { lifeos: string[]; hunter: string[] } {
  const today = todayISO();
  const ids = resolveRouteIds(dbPath);
  const weekStart = weekStartFor(today);
  return {
    lifeos: [
      "/analytics",
      "/body",
      "/calendar",
      `/daily/${today}`,
      "/daily",
      "/dashboard",
      `/finance/accounts/${ids.accountId}`,
      "/finance/accounts",
      "/finance/alerts",
      "/finance/budgets",
      "/finance/categories",
      "/finance/import",
      "/finance",
      "/finance/recurring",
      "/finance/savings",
      "/finance/spending",
      "/finance/transactions",
      `/finance/investments/${ids.holdingId}`,
      "/finance/investments",
      `/goals/${ids.goalId}`,
      "/goals",
      "/goals/week",
      `/hobbies/${ids.trackerId}`,
      "/hobbies",
      `/learning/${ids.learningFieldId}`,
      "/learning",
      `/reviews/week/${weekStart}`,
      "/reviews",
      "/settings/account",
      "/settings/agent",
      "/settings/areas",
      "/settings/data",
      "/settings/integrations",
      "/settings/notifications",
      "/settings/preferences",
      "/settings",
      "/tasks",
      "/today",
      "/vision",
    ],
    hunter: ["/gym", "/gym/log", "/gym/quest", "/gym/records"],
  };
}

/** Routes covered by the UI audit: the sweep list plus the extra states. */
export function auditRoutes(dbPath?: string): string[] {
  const { lifeos, hunter } = allRoutes(dbPath);
  const routes = [...lifeos, ...hunter];
  const extras = [
    "/analytics?tab=goals",
    "/analytics?tab=habits",
    "/analytics?tab=body",
    "/analytics?tab=learning",
    "/analytics?tab=finance",
    "/analytics?tab=gym",
    "/analytics?tab=mood",
    "/finance/alerts",
    "/finance/import?tab=bank",
    "/finance/import?tab=cas",
    "/welcome",
    "/login",
  ];
  for (const extra of extras) {
    if (!routes.includes(extra)) routes.push(extra);
  }
  return routes;
}
