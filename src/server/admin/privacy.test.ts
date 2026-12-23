import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(process.cwd(), "src");

/**
 * Explicit allow-list of admin files permitted to touch per-user data.
 * Each entry maps a repo-relative file path to the justification written in
 * docs/admin/ADMIN.md. Empty: no admin file may read per-user content.
 */
const ALLOWED_FILES: Record<string, string> = {};

const CONTENT_TABLE_EXPORTS = [
  "areas",
  "goals",
  "tasks",
  "dailyEntries",
  "wins",
  "reviews",
  "trackers",
  "trackerLogs",
  "bodyMetrics",
  "learningFields",
  "learningItems",
  "learningSessions",
  "learningNotes",
  "finCategories",
  "categorizeRules",
  "recurringTransactions",
  "transactions",
  "budgets",
  "finAccounts",
  "finPockets",
  "invHoldings",
  "invValuations",
  "finTransfers",
  "savingsGoals",
  "savingsEntries",
  "exercises",
  "workouts",
  "workoutSets",
  "personalRecords",
  "quests",
  "questTemplates",
  "xpEvents",
  "achievements",
  "integrations",
  "alertInbox",
  "calendarEventsCache",
  "settings",
  "vision",
  "jobRuns",
  "pushSubscriptions",
  "reminderSettings",
  "externalActivities",
  "agentActions",
  "agentMessages",
  "agentUsage",
] as const;

const CONTENT_TABLE_PATTERN = new RegExp(`\\b(?:${CONTENT_TABLE_EXPORTS.join("|")})\\b`);
const USER_DB_MODULE_PATTERN = /server\/db\/(?:schema|client|context)\b/;
const GET_DB_CALL_PATTERN = /\bget(?:User)?Db\s*\(/;

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(child));
    else if (/\.(?:ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      files.push(child);
    }
  }
  return files;
}

function relative(file: string): string {
  return path.relative(process.cwd(), file);
}

type Violation = { file: string; reason: string };

function scanFile(file: string): Violation[] {
  const source = fs.readFileSync(file, "utf8");
  const violations: Violation[] = [];
  const rel = relative(file);

  if (GET_DB_CALL_PATTERN.test(source)) {
    violations.push({ file: rel, reason: "calls getDb()/getUserDb()" });
  }
  if (CONTENT_TABLE_PATTERN.test(source)) {
    // Only imports/identifiers matter; string literals such as "/tasks" are allowed.
    const stripped = source
      .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""')
      .replace(/\/\/.*$/gm, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      // Bare JSX text (e.g. "All areas") is not a code identifier.
      .replace(/>[^<>{}]*</g, "><");
    if (CONTENT_TABLE_PATTERN.test(stripped)) {
      violations.push({ file: rel, reason: "references a per-user content table" });
    }
    const importBlocks = source.match(/import[\s\S]*?from\s+["'][^"']+["']/g) ?? [];
    if (importBlocks.some((block) => CONTENT_TABLE_PATTERN.test(block))) {
      violations.push({ file: rel, reason: "imports a per-user content table" });
    }
  }
  const importBlocks = source.match(/import[\s\S]*?from\s+["'][^"']+["']/g) ?? [];
  if (importBlocks.some((block) => USER_DB_MODULE_PATTERN.test(block))) {
    violations.push({ file: rel, reason: "imports the per-user database modules" });
  }
  return violations;
}

describe("admin privacy boundary", () => {
  it("admin server, pages, components and API sources never read per-user content tables or getDb", () => {
    for (const [file, reason] of Object.entries(ALLOWED_FILES)) {
      expect(
        reason.trim().length,
        `allow-list entry ${file} needs a justification`,
      ).toBeGreaterThan(0);
    }
    const files = [
      ...walk(path.join(ROOT, "server", "admin")),
      ...walk(path.join(ROOT, "app", "(admin)")),
      ...walk(path.join(ROOT, "components", "admin")),
      ...walk(path.join(ROOT, "app", "api", "admin")),
    ].filter((file) => !(relative(file) in ALLOWED_FILES));

    expect(files.length).toBeGreaterThan(0);
    const violations = files.flatMap(scanFile);
    expect(violations).toEqual([]);
  });
});
