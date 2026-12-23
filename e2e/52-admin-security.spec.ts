import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DB_PATH.replace(/\.db$/i, "-users");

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

function discoveredPageTemplates(): string[] {
  const root = path.join(process.cwd(), "src", "app", "(admin)");
  return walk(root, (file) => file.endsWith(`${path.sep}page.tsx`))
    .map((file) => {
      const rel = path.relative(root, file).replace(/\\/g, "/");
      const route = `/${rel.replace(/\/page\.tsx$/, "")}`;
      return route.replace(/\/\[\.\.\.[^\]]+\]/g, "/matrix").replace(/\/\[[^\]]+\]/g, "/[param]");
    })
    .sort();
}

function concretePageRoute(template: string, params: { userId: string; errorId: string }): string {
  if (template === "/admin/users/[param]") return `/admin/users/${params.userId}`;
  if (template === "/admin/errors/[param]") return `/admin/errors/${params.errorId}`;
  return template.replace(/\[param\]/g, "matrix-param");
}

function discoveredApiRoutes(): Array<{ template: string; path: string; methods: string[] }> {
  const root = path.join(process.cwd(), "src", "app", "api", "admin");
  return walk(root, (file) => file.endsWith(`${path.sep}route.ts`))
    .map((file) => {
      const rel = path.relative(root, file).replace(/\\/g, "/");
      const template = `/api/admin/${rel.replace(/\/route\.ts$/, "")}`;
      const source = fs.readFileSync(file, "utf8");
      const methods = Array.from(
        new Set(
          Array.from(
            source.matchAll(
              /export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
            ),
            (match) => match[1],
          ),
        ),
      );
      const concrete = template
        .replace(/\/\[\.\.\.[^\]]+\]/g, "/matrix-route")
        .replace(/\/\[[^\]]+\]/g, "/matrix-param");
      return { template, path: concrete, methods };
    })
    .sort((a, b) => a.template.localeCompare(b.template));
}

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}-${stamp}@admin-matrix-${stamp}.example.com`;
}

async function createMember(
  browser: Browser,
  baseURL: string,
  email: string,
): Promise<{ context: BrowserContext; id: string }> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET, name: "Matrix Member" },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  return { context, id: body.user.id };
}

function seedErrorRow(ownerId: string): { id: string; fingerprint: string } {
  const id = `matrix-error-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const fingerprint = `matrix-fp-${id}`;
  const now = Date.now();
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        `insert into app_errors
          (id, fingerprint, source, name, message_redacted, stack_redacted, count, first_seen, last_seen, affected_users, status)
         values (?, ?, 'client', 'MatrixError', 'Matrix test error', 'Route: /matrix', 1, ?, ?, 1, 'open')`,
      )
      .run(id, fingerprint, now, now);
    sqlite
      .prepare("insert into app_error_hits (id, error_id, user_id, at) values (?, ?, ?, ?)")
      .run(`hit-${id}`, id, ownerId, now);
  });
  return { id, fingerprint };
}

function cleanupErrorRow(error: { id: string; fingerprint: string }): void {
  withSystemDb((sqlite) => {
    sqlite.prepare("delete from app_error_hits where error_id = ?").run(error.id);
    sqlite
      .prepare("delete from app_errors where id = ? or fingerprint = ?")
      .run(error.id, error.fingerprint);
  });
}

test.describe("admin route matrix", () => {
  test("every page and API route is owner-only with no-store and noindex headers", async ({
    browser,
    baseURL,
    page,
  }) => {
    const owner = ownerRow();
    const email = uniqueEmail("matrix");
    const member = await createMember(browser, baseURL!, email);
    const error = seedErrorRow(owner.id);
    const pages = discoveredPageTemplates();
    const apis = discoveredApiRoutes();

    try {
      expect(pages.length, "admin pages discovered").toBeGreaterThanOrEqual(9);
      expect(pages).toEqual(
        expect.arrayContaining([
          "/admin",
          "/admin/users",
          "/admin/users/[param]",
          "/admin/activity",
          "/admin/errors",
          "/admin/errors/[param]",
          "/admin/agent-logs",
          "/admin/system",
          "/admin/audit",
        ]),
      );
      expect(apis.length, "admin API routes discovered").toBeGreaterThan(0);
      for (const api of apis) {
        expect(api.methods.length, `${api.template} exports HTTP methods`).toBeGreaterThan(0);
      }

      const concretePages = pages.map((template) =>
        concretePageRoute(template, { userId: owner.id, errorId: error.id }),
      );

      // Member: plain 404 for every page and every API method.
      for (const route of concretePages) {
        const response = await member.context.request.get(route, { maxRedirects: 0 });
        expect(response.status(), `member GET ${route}`).toBe(404);
        const body = await response.text();
        expect(body, `member ${route} body`).not.toContain("Admin navigation");
        expect(body, `member ${route} body`).not.toContain("Who is using Planvell right now");
      }
      for (const api of apis) {
        for (const method of api.methods) {
          const response = await member.context.request.fetch(api.path, {
            method,
            maxRedirects: 0,
          });
          expect(response.status(), `member ${method} ${api.path}`).toBe(404);
          expect(response.headers()["cache-control"]).toContain("no-store");
          expect(response.headers()["x-robots-tag"]).toContain("noindex");
          expect(await response.text()).toBe("Not found.");
        }
      }

      // Signed-out: redirect to /login or 401.
      const anonymous = await browser.newContext({
        baseURL,
        viewport: { width: 1280, height: 900 },
        storageState: { cookies: [], origins: [] },
      });
      try {
        for (const route of concretePages) {
          const response = await anonymous.request.get(route, { maxRedirects: 0 });
          const status = response.status();
          const location = response.headers()["location"] ?? "";
          const redirected =
            [301, 302, 303, 307, 308].includes(status) && location.includes("/login");
          expect(
            redirected || status === 401,
            `signed-out GET ${route} -> ${status} ${location}`,
          ).toBe(true);
        }
        for (const api of apis) {
          for (const method of api.methods) {
            const response = await anonymous.request.fetch(api.path, {
              method,
              maxRedirects: 0,
            });
            const status = response.status();
            const location = response.headers()["location"] ?? "";
            const redirected =
              [301, 302, 303, 307, 308].includes(status) && location.includes("/login");
            expect(
              redirected || status === 401,
              `signed-out ${method} ${api.path} -> ${status}`,
            ).toBe(true);
          }
        }
      } finally {
        await anonymous.close();
      }

      // Owner: 200 for every page and API method.
      for (const route of concretePages) {
        const response = await page.goto(route);
        expect(response?.status(), `owner GET ${route}`).toBe(200);
        expect(response?.headers()["cache-control"], `${route} cache-control`).toContain(
          "no-store",
        );
        expect(response?.headers()["x-robots-tag"], `${route} x-robots-tag`).toContain("noindex");
        await expect(page.locator('meta[name="robots"]'), `${route} meta robots`).toHaveAttribute(
          "content",
          /noindex/,
        );
      }
      for (const api of apis) {
        for (const method of api.methods) {
          const response = await page.context().request.fetch(api.path, {
            method,
            maxRedirects: 0,
          });
          expect(response.status(), `owner ${method} ${api.path}`).toBe(200);
          expect(response.headers()["cache-control"]).toContain("no-store");
          expect(response.headers()["x-robots-tag"]).toContain("noindex");
          expect(await response.json()).toEqual({ ok: true });
        }
      }
    } finally {
      cleanupErrorRow(error);
      await member.context.close();
      if (fs.existsSync(SYSTEM_DB_PATH)) {
        withSystemDb((sqlite) => {
          sqlite.prepare("delete from users where id = ?").run(member.id);
        });
        for (const suffix of ["", "-wal", "-shm"]) {
          fs.rmSync(path.join(USERS_DIR, `${member.id}.db${suffix}`), { force: true });
        }
      }
    }
  });
});
