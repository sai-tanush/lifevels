import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { waitForHydrated } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DB_PATH.replace(/\.db$/i, "-users");
const BACKUP_DIR = process.env.BACKUP_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.BACKUP_DIR.trim())
  : path.join(path.dirname(DB_PATH), "backups");

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function ownerRow(): { id: string; email: string } {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare("select id, email from users where role = 'owner' order by created_at limit 1")
      .get() as { id: string; email: string } | undefined;
    if (!row) throw new Error("Owner account is missing from the e2e system database.");
    return row;
  });
}

function seedAuditEntry(input: {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  detailJson: string;
}): string {
  const id = `polish-audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        `insert into admin_audit
          (id, actor_id, action, target_type, target_id, detail_json, created_at)
         values (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.actorId,
        input.action,
        input.targetType,
        input.targetId,
        input.detailJson,
        Date.now(),
      );
  });
  return id;
}

function deleteAuditEntries(ids: string[]): void {
  if (ids.length === 0) return;
  withSystemDb((sqlite) => {
    const remove = sqlite.prepare("delete from admin_audit where id = ?");
    for (const id of ids) remove.run(id);
  });
}

async function createMember(
  browser: Browser,
  baseURL: string,
  email: string,
): Promise<{ context: BrowserContext; id: string; page: Page }> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  return { context, id: body.user.id, page: await context.newPage() };
}

function cleanupMember(id: string): void {
  withSystemDb((sqlite) => {
    for (const table of [
      "user_presence",
      "activity_events",
      "user_credentials",
      "auth_tokens",
      "api_tokens",
      "login_events",
    ]) {
      const column = table === "login_events" ? "user_id" : "user_id";
      sqlite.prepare(`delete from ${table} where ${column} = ?`).run(id);
    }
    sqlite.prepare("delete from users where id = ?").run(id);
  });
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(path.join(USERS_DIR, `${id}.db${suffix}`), { force: true });
  }
}

test("a member's 404 /admin visit is not counted as Admin presence or activity", async ({
  browser,
  baseURL,
}) => {
  const email = `polish-member-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.com`;
  const member = await createMember(browser, baseURL!, email);
  try {
    const response = await member.page.goto("/admin");
    expect(response?.status()).toBe(404);
    await member.page.waitForTimeout(500);

    const recorded = withSystemDb((sqlite) => ({
      presence: (
        sqlite
          .prepare("select count(*) as c from user_presence where user_id = ? and area = 'Admin'")
          .get(member.id) as { c: number }
      ).c,
      activity: (
        sqlite
          .prepare(
            "select count(*) as c from activity_events where user_id = ? and area = 'Admin'",
          )
          .get(member.id) as { c: number }
      ).c,
    }));
    expect(recorded).toEqual({ presence: 0, activity: 0 });
  } finally {
    await member.context.close();
    cleanupMember(member.id);
  }
});

test("audit detail renders readable chips, long values with titles and a raw toggle", async ({
  page,
}) => {
  const owner = ownerRow();
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const action = `polish.audit.${suffix}`;
  const targetId = `polish-target-${suffix}`;
  const longNote = `structured detail ${"x".repeat(220)}`;
  const detailJson = JSON.stringify({
    maskedEmail: "a***@example.com",
    nested: { status: "active", note: longNote },
    roles: ["owner", "member"],
    count: 2,
  });
  const auditId = seedAuditEntry({
    actorId: owner.id,
    action,
    targetType: "user",
    targetId,
    detailJson,
  });

  try {
    await page.goto(`/admin/audit?action=${encodeURIComponent(action)}&target=${encodeURIComponent(targetId)}`);
    await waitForHydrated(page);
    await expect(page.getByRole("heading", { name: "Audit log", level: 1 })).toBeVisible();
    const row = page.locator("tr", { hasText: action }).first();
    await expect(row).toBeVisible();

    const chips = row.getByTestId("admin-audit-detail-chip");
    await expect(chips.filter({ hasText: "Masked email" })).toContainText("a***@example.com");
    const nestedChip = chips.filter({ hasText: "Nested" });
    await expect(nestedChip).toContainText('{"status":"active"');
    await expect(nestedChip.getByTestId("admin-audit-detail-value")).toHaveAttribute(
      "title",
      JSON.stringify({ status: "active", note: longNote }),
    );
    await expect(nestedChip.getByTestId("admin-audit-detail-value")).toHaveClass(/truncate/);
    await expect(chips.filter({ hasText: "Roles" })).toContainText("owner, member");
    await expect(chips.filter({ hasText: "Count" })).toContainText("2");
    await expect(row).not.toContainText("[object Object]");

    const raw = row.getByTestId("admin-audit-detail-raw");
    await expect(raw.locator("summary")).toHaveText("Raw");
    await expect(raw.locator("code")).toBeHidden();
    await raw.locator("summary").click();
    await expect(raw.locator("code")).toBeVisible();
    await expect(raw.locator("code")).toContainText('"maskedEmail":"a***@example.com"');
  } finally {
    deleteAuditEntries([auditId]);
  }
});

test("user detail audit entries render detail as chips, not raw JSON", async ({ page }) => {
  const owner = ownerRow();
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const action = `polish.user.${suffix}`;
  const detailJson = JSON.stringify({ maskedEmail: "u***@example.com", reason: "disabled" });
  const auditId = seedAuditEntry({
    actorId: owner.id,
    action,
    targetType: "user",
    targetId: owner.id,
    detailJson,
  });

  try {
    await page.goto(`/admin/users/${owner.id}`);
    await waitForHydrated(page);
    const entry = page
      .getByTestId("admin-user-audit-entry")
      .filter({ hasText: action })
      .first();
    await expect(entry).toBeVisible();
    await expect(entry).toContainText("Masked email");
    await expect(entry).toContainText("u***@example.com");
    await expect(entry).toContainText("Reason");
    await expect(entry).toContainText("disabled");
    await expect(entry).not.toContainText("[object Object]");
    const raw = entry.getByTestId("admin-audit-detail-raw");
    await expect(raw.locator("summary")).toHaveText("Raw");
    await expect(raw.locator("code")).toBeHidden();
  } finally {
    deleteAuditEntries([auditId]);
  }
});

test("system Backups and Storage sizes render human GB units and disk free is compact", async ({
  page,
}) => {
  const folder = path.join(BACKUP_DIR, "2099-12-31");
  const usersFolder = path.join(folder, "users");
  const sparseSize = 1.5 * 1024 ** 3;
  fs.mkdirSync(usersFolder, { recursive: true });
  const systemFile = path.join(folder, "system.db");
  const userFile = path.join(usersFolder, "owner.db");
  fs.writeFileSync(systemFile, "");
  fs.truncateSync(systemFile, 1.25 * 1024 ** 3);
  fs.writeFileSync(userFile, "");
  fs.truncateSync(userFile, 0.25 * 1024 ** 3);

  try {
    await page.goto("/admin/system");
    await waitForHydrated(page);
    await expect(page.getByRole("heading", { name: "System", level: 1 })).toBeVisible();

    const backups = page.getByTestId("system-backups");
    await expect(page.getByTestId("system-backup-size")).toContainText("1.5 GB");
    await expect(backups).toContainText("1.3 GB");
    await expect(backups).toContainText("256 MB");

    const diskFree = page.getByTestId("system-disk-free");
    const diskText = (await diskFree.locator("span").nth(1).innerText()).trim();
    expect(diskText).toMatch(/^\d+(?:\.\d)? (?:B|KB|MB|GB|TB)$/);
    const [, rawValue, unit] = /^(\d+(?:\.\d)?) (B|KB|MB|GB|TB)$/.exec(diskText) ?? [];
    const numeric = Number(rawValue);
    expect(numeric, `disk free ${diskText}`).toBeGreaterThanOrEqual(0);
    if (unit === "KB") expect(numeric).toBeLessThan(1024);
    if (unit === "MB") expect(numeric).toBeLessThan(1024);
    if (unit === "GB") expect(numeric).toBeLessThan(1024);
    expect(diskText).not.toMatch(/\.\d{2,} /);

    const storageTotal = page.getByTestId("system-storage-total");
    expect(await storageTotal.innerText()).toMatch(/\b(?:B|KB|MB|GB|TB)\b/);
    expect(sparseSize).toBeGreaterThan(0);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
