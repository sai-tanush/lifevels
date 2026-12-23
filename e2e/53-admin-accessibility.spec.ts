import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "@playwright/test";
import { collectAxeFindings, injectAxe, waitForRouteReady } from "../scripts/ui-audit/checks";
import { todayISO } from "./helpers";

const AUTH_FILE = path.resolve(process.cwd(), "e2e/.auth/user.json");
const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DB_PATH.replace(/\.db$/i, "-users");

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function walk(dir: string, filter: (file: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(child, filter));
    else if (filter(child)) files.push(child);
  }
  return files;
}

function pageTemplates(): string[] {
  const root = path.join(process.cwd(), "src", "app", "(admin)");
  return walk(root, (file) => file.endsWith(`${path.sep}page.tsx`))
    .map((file) => {
      const rel = path.relative(root, file).replace(/\\/g, "/");
      return `/${rel.replace(/\/page\.tsx$/, "")}`
        .replace(/\/\[\.\.\.[^\]]+\]/g, "/matrix")
        .replace(/\/\[[^\]]+\]/g, "/[param]");
    })
    .sort();
}

type Fixture = {
  memberId: string;
  memberEmail: string;
  ownerId: string;
  errorId: string;
  auditId: string;
  emailId: string;
};

let fixture: Fixture | null = null;

function seedFixture(): Fixture {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const memberId = `axe-member-${stamp}`;
  const memberEmail = `axe-member-${stamp}@admin-axe-${stamp}.example.com`;
  const errorId = `axe-error-${stamp}`;
  const auditId = `axe-audit-${stamp}`;
  const emailId = `axe-email-${stamp}`;
  const now = Date.now();
  let ownerId = "";
  withSystemDb((sqlite) => {
    const owner = sqlite
      .prepare("select id from users where role = 'owner' order by created_at limit 1")
      .get() as { id: string } | undefined;
    if (!owner) throw new Error("Owner account is missing.");
    ownerId = owner.id;
    const local = memberEmail.split("@")[0]?.[0] ?? "m";
    const masked = `${local}***@${memberEmail.split("@")[1]}`;
    sqlite
      .prepare(
        `insert into users
          (id, email, name, image, db_path, role, status, email_verified_at, last_login_at, session_version, created_at)
         values (?, ?, 'Axe Member', null, ?, 'member', 'active', ?, ?, 0, ?)`,
      )
      .run(memberId, memberEmail, path.join(USERS_DIR, `${memberId}.db`), now, now, now);
    sqlite
      .prepare(
        `insert into user_presence (user_id, last_seen_at, area, device, updated_at)
         values (?, ?, 'Tasks', 'mobile', ?)`,
      )
      .run(memberId, now, now);
    sqlite
      .prepare(
        `insert into login_events
          (id, user_id, email_masked, method, success, reason, ip_trunc, ua_family, created_at)
         values (?, ?, ?, 'google', 1, 'ok', '203.0.113.0/24', 'Chrome desktop', ?)`,
      )
      .run(`axe-login-${stamp}`, memberId, masked, now);
    sqlite
      .prepare(
        `insert into email_outbox
          (id, to_email, template, variables_json, status, attempts, sent_at, created_at)
         values (?, ?, 'welcome', '{}', 'sent', 1, ?, ?)`,
      )
      .run(emailId, memberEmail, now, now);
    sqlite
      .prepare(
        `insert into admin_audit
          (id, actor_id, action, target_type, target_id, detail_json, ip_trunc, created_at)
         values (?, ?, 'user.enable', 'user', ?, ?, '203.0.113.0/24', ?)`,
      )
      .run(auditId, owner.id, memberId, JSON.stringify({ maskedEmail: masked }), now);
    sqlite
      .prepare(
        `insert into activity_events (id, user_id, area, action, created_at)
         values (?, ?, 'Tasks', 'task.created', ?)`,
      )
      .run(`axe-activity-${stamp}`, memberId, now);
    sqlite
      .prepare(
        `insert into activity_daily (user_id, day, area, count, updated_at)
         values (?, ?, 'Tasks', 3, ?)`,
      )
      .run(memberId, todayISO(), now);
    sqlite
      .prepare(
        `insert into agent_runs
          (id, user_id, provider, model, status, latency_ms, tool_names_json, tokens_in, tokens_out,
           auto_applied, auto_applied_count, proposals_created, proposals_confirmed, tool_failures_json,
           guard_hits_json, daily_cap, calls_today, created_at)
         values (?, ?, 'openai_compatible', 'fake-model', 'ok', 120, '["add_task"]', 10, 5,
                 1, 2, 2, 1, '[]', '["plausibility_ask"]', 50, 1, ?)`,
      )
      .run(`axe-run-${stamp}`, memberId, now);
    sqlite
      .prepare(
        `insert into app_errors
          (id, fingerprint, source, name, message_redacted, stack_redacted, count, first_seen,
           last_seen, affected_users, status)
         values (?, ?, 'client', 'DemoError', 'Something went wrong while saving',
                 'Route: /tasks\nError: DemoError\n    at demoTasks (/app/tasks/page.tsx:1:1)',
                 2, ?, ?, 1, 'open')`,
      )
      .run(errorId, `axe-fp-${stamp}`, now - 3_600_000, now - 60_000);
    sqlite
      .prepare("insert into app_error_hits (id, error_id, user_id, at) values (?, ?, ?, ?)")
      .run(`axe-hit-${stamp}`, errorId, memberId, now - 60_000);
  });
  return { memberId, memberEmail, ownerId, errorId, auditId, emailId };
}

function cleanupFixture(f: Fixture): void {
  withSystemDb((sqlite) => {
    sqlite.prepare("delete from app_error_hits where error_id = ?").run(f.errorId);
    sqlite.prepare("delete from app_errors where id = ?").run(f.errorId);
    sqlite.prepare("delete from users where id = ?").run(f.memberId);
    sqlite.prepare("delete from user_presence where user_id = ?").run(f.memberId);
    sqlite.prepare("delete from login_events where user_id = ?").run(f.memberId);
    sqlite
      .prepare("delete from email_outbox where id = ? or user_id = ?")
      .run(f.emailId, f.memberId);
    sqlite
      .prepare("delete from admin_audit where id = ? or target_id = ?")
      .run(f.auditId, f.memberId);
    sqlite.prepare("delete from activity_events where user_id = ?").run(f.memberId);
    sqlite
      .prepare("delete from activity_daily where user_id = ? and day = ?")
      .run(f.memberId, todayISO());
    sqlite.prepare("delete from agent_runs where user_id = ?").run(f.memberId);
  });
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(path.join(USERS_DIR, `${f.memberId}.db${suffix}`), { force: true });
  }
}

test.beforeAll(() => {
  fixture = seedFixture();
});

test.afterAll(() => {
  if (fixture) cleanupFixture(fixture);
});

function concreteRoutes(f: Fixture): string[] {
  return pageTemplates().map((template) => {
    if (template === "/admin/users/[param]") return `/admin/users/${f.memberId}`;
    if (template === "/admin/errors/[param]") return `/admin/errors/${f.errorId}`;
    return template.replace(/\[param\]/g, "matrix-param");
  });
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [1280, 390] as const) {
    test(`every admin page passes axe (${theme}, ${width}px)`, async ({ browser, baseURL }) => {
      test.setTimeout(240_000);
      const f = fixture;
      if (!f) throw new Error("Admin accessibility fixture missing.");
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: width === 390 ? 844 : 900 },
        reducedMotion: "reduce",
        storageState: AUTH_FILE,
      });
      await context.addInitScript((value) => {
        try {
          window.localStorage.setItem("theme", value);
        } catch {
          // storage unavailable
        }
      }, theme);
      const page = await context.newPage();
      const issues: Array<Record<string, unknown>> = [];
      try {
        for (const route of concreteRoutes(f)) {
          const response = await page.goto(route, { waitUntil: "load", timeout: 30_000 });
          expect(response?.status(), `${route} status`).toBe(200);
          await waitForRouteReady(page, theme);
          await injectAxe(page);
          const findings = await collectAxeFindings(page);
          for (const finding of findings) issues.push({ route, ...finding });
          if (width === 390) {
            const overflow = await page.evaluate(() => ({
              scrollWidth: Math.max(
                document.documentElement.scrollWidth,
                document.body.scrollWidth,
              ),
              innerWidth: window.innerWidth,
            }));
            if (overflow.scrollWidth > overflow.innerWidth + 1) {
              issues.push({ route, type: "overflow", ...overflow });
            }
          }
        }
        expect(issues, `${theme} @ ${width}px`).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}
