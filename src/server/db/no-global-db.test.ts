import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(process.cwd(), "src");

const ALLOWED_FILES = new Set([
  "server/db/client.ts",
  "server/db/context.ts",
  "server/db/seed.ts",
  "server/db/migrate.ts",
  "instrumentation.ts",
  "server/actions/auth.ts",
]);

const ALLOWED_PREFIXES = ["server/system/", "lib/auth/", "app/api/auth/"];

function isAllowed(relativePath: string): boolean {
  if (relativePath.endsWith(".test.ts")) return true;
  if (ALLOWED_FILES.has(relativePath)) return true;
  return ALLOWED_PREFIXES.some((prefix) => relativePath.startsWith(prefix));
}

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listSourceFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const IMPORT_RE =
  /(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?((?:[^;'"])*?)\s+from\s+["'](?:@\/server\/db\/client|(?:\.{1,2}\/)+(?:server\/)?(?:db\/)?client)["']/g;

function findLegacyImports(relativePath: string, source: string): string[] {
  const violations: string[] = [];
  for (const match of source.matchAll(IMPORT_RE)) {
    const clause = match[1];
    if (/\b(db|sqlite)\b/.test(clause)) {
      violations.push(`${relativePath}: ${match[0].replace(/\s+/g, " ")}`);
    }
  }
  return violations;
}

describe("db access guard", () => {
  it("no source file outside the allowed list imports db or sqlite from the legacy client", () => {
    const violations: string[] = [];
    for (const file of listSourceFiles(ROOT)) {
      const relativePath = path.relative(ROOT, file).split(path.sep).join("/");
      if (isAllowed(relativePath)) continue;
      const source = fs.readFileSync(file, "utf8");
      violations.push(...findLegacyImports(relativePath, source));
    }
    expect(violations).toEqual([]);
  });
});

describe("test database isolation", () => {
  it("never resolves unit-test databases to data/planner.db", () => {
    const defaultDb = path.resolve(process.cwd(), "data", "planner.db");
    const defaultSystemDb = path.resolve(process.cwd(), "data", "planner.system.db");
    const dbPath = path.resolve(process.env.DATABASE_PATH ?? "");
    const systemPath = path.resolve(process.env.SYSTEM_DATABASE_PATH ?? "");
    expect(process.env.DATABASE_PATH).toBeTruthy();
    expect(process.env.SYSTEM_DATABASE_PATH).toBeTruthy();
    expect(dbPath).not.toBe(defaultDb);
    expect(systemPath).not.toBe(defaultSystemDb);
    const tmp = fs.realpathSync(os.tmpdir());
    expect(fs.realpathSync(path.dirname(dbPath)).startsWith(tmp)).toBe(true);
    expect(fs.realpathSync(path.dirname(systemPath)).startsWith(tmp)).toBe(true);
  });
});
