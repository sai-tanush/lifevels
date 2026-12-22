import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TOKEN_SECRET = "v1.integration-secret-marker-that-must-not-leak";
const PUSH_AUTH_SECRET = "push-auth-secret-marker-that-must-not-leak";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let exportMod: typeof import("./export");
let backupsMod: typeof import("./backups");

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((entry) => entry.length > 1 || entry[0] !== "");
}

function tableNames(sqlite: Database.Database): string[] {
  return (
    sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>
  )
    .map((row) => row.name)
    .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("__drizzle"));
}

function countRows(sqlite: Database.Database, table: string): number {
  return (sqlite.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c;
}

function snapshot(sqlite: Database.Database) {
  return {
    tables: Object.fromEntries(
      tableNames(sqlite).map((table) => [table, countRows(sqlite, table)]),
    ),
    totals: {
      transactionExpense: (
        sqlite
          .prepare(
            "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM transactions WHERE type = 'expense'",
          )
          .get() as { v: number }
      ).v,
      transactionIncome: (
        sqlite
          .prepare(
            "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM transactions WHERE type = 'income'",
          )
          .get() as { v: number }
      ).v,
      budgets: (
        sqlite.prepare("SELECT COALESCE(SUM(limit_paise), 0) AS v FROM budgets").get() as {
          v: number;
        }
      ).v,
      savings: (
        sqlite.prepare("SELECT COALESCE(SUM(amount_paise), 0) AS v FROM savings_entries").get() as {
          v: number;
        }
      ).v,
      xp: (sqlite.prepare("SELECT COALESCE(SUM(xp), 0) AS v FROM xp_events").get() as { v: number })
        .v,
    },
  };
}

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-export-integrity-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  process.env.BACKUP_DIR = path.join(tmpDir, "backups");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  exportMod = await import("./export");
  backupsMod = await import("./backups");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };

  const sqlite = dbMod.sqlite;
  const now = Date.now();
  sqlite
    .prepare("INSERT INTO fin_categories (id, name, type) VALUES (?, ?, ?)")
    .run("cat-food", "Food", "expense");
  sqlite
    .prepare("INSERT INTO fin_categories (id, name, type) VALUES (?, ?, ?)")
    .run("cat-salary", "Salary", "income");
  sqlite
    .prepare(
      "INSERT INTO transactions (id, date, amount_paise, type, category_id, account, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      "tx-1",
      "2026-12-01",
      123456,
      "expense",
      "cat-food",
      "UPI",
      'Lunch, with "quotes"\nand a newline',
    );
  sqlite
    .prepare(
      "INSERT INTO transactions (id, date, amount_paise, type, category_id, account, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run("tx-2", "2026-12-02", 9000000, "income", "cat-salary", "Bank", "Salary");
  sqlite
    .prepare("INSERT INTO budgets (id, category_id, month, limit_paise) VALUES (?, ?, ?, ?)")
    .run("budget-1", "cat-food", "2026-12", 1500000);
  sqlite
    .prepare("INSERT INTO savings_goals (id, name, target_paise) VALUES (?, ?, ?)")
    .run("sav-1", "Emergency Fund", 40000000);
  sqlite
    .prepare("INSERT INTO savings_entries (id, goal_id, date, amount_paise) VALUES (?, ?, ?, ?)")
    .run("sav-e-1", "sav-1", "2026-12-01", 2500000);
  sqlite
    .prepare(
      "INSERT INTO workouts (id, date, type, duration_min, xp_awarded) VALUES (?, ?, ?, ?, ?)",
    )
    .run("wo-1", "2026-12-01", "strength", 45, 105);
  sqlite
    .prepare(
      "INSERT INTO workout_sets (id, workout_id, set_no, reps, weight_kg) VALUES (?, ?, ?, ?, ?)",
    )
    .run("ws-1", "wo-1", 1, 8, 60);
  sqlite
    .prepare("INSERT INTO trackers (id, name, kind) VALUES (?, ?, ?)")
    .run("tr-1", "Meditation", "bool");
  sqlite
    .prepare("INSERT INTO tracker_logs (id, tracker_id, date, value) VALUES (?, ?, ?, ?)")
    .run("tl-1", "tr-1", "2026-12-01", 1);
  sqlite
    .prepare("INSERT INTO daily_entries (date, top3, mood, energy, journal) VALUES (?, ?, ?, ?, ?)")
    .run("2026-12-01", JSON.stringify(["One", "Two", "Three"]), 4, 4, "A normal day.");
  sqlite
    .prepare("INSERT INTO tasks (id, title, due_date, status) VALUES (?, ?, ?, ?)")
    .run("task-1", "Write report", "2026-12-01", "done");
  sqlite
    .prepare("INSERT INTO xp_events (id, ts, module, xp) VALUES (?, ?, ?, ?)")
    .run("xp-1", now, "gym", 105);
  sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("timezone", "Asia/Kolkata");
  sqlite
    .prepare(
      "INSERT INTO integrations (provider, tokens_encrypted, settings, updated_at) VALUES (?, ?, ?, ?)",
    )
    .run(
      "google_calendar",
      TOKEN_SECRET,
      JSON.stringify({ accountEmail: "user@example.com" }),
      now,
    );
  sqlite
    .prepare("INSERT INTO push_subscriptions (id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)")
    .run("push-1", "https://push.example.test/abc", "p256dh-key-material", PUSH_AUTH_SECRET);
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("export integrity", () => {
  it("JSON export includes every table with matching row counts and no secrets", async () => {
    const sqlite = dbMod.sqlite;
    const data = await exportMod.exportAllTables();
    const expectedTables = tableNames(sqlite);
    expect(Object.keys(data.tables).sort()).toEqual(expectedTables);
    for (const table of expectedTables) {
      expect(data.tables[table].length, `${table} row count`).toBe(countRows(sqlite, table));
    }

    const json = JSON.stringify(data);
    expect(json).not.toContain(TOKEN_SECRET);
    expect(json).not.toContain(PUSH_AUTH_SECRET);
    expect(json).not.toContain("p256dh-key-material");
    const integration = data.tables.integrations[0] as Record<string, unknown>;
    expect(integration).toBeTruthy();
    expect(integration.provider).toBe("google_calendar");
    expect(Object.keys(integration)).not.toContain("tokensEncrypted");
    expect(Object.keys(integration)).not.toContain("tokens_encrypted");

    const txRows = data.tables.transactions as Array<Record<string, unknown>>;
    expect(txRows).toHaveLength(2);
    expect(txRows.map((row) => row.amount_paise).sort((a, b) => Number(a) - Number(b))).toEqual([
      123456, 9000000,
    ]);
    for (const row of txRows) expect(Number.isInteger(row.amount_paise)).toBe(true);
    const budgets = data.tables.budgets as Array<Record<string, unknown>>;
    expect(budgets[0].limit_paise).toBe(1500000);
    const savings = data.tables.savings_entries as Array<Record<string, unknown>>;
    expect(savings[0].amount_paise).toBe(2500000);
  });

  it("CSV zip has one matching file per table with matching row counts and paise amounts", async () => {
    const sqlite = dbMod.sqlite;
    const expectedTables = tableNames(sqlite);
    const zip = await JSZip.loadAsync(await exportMod.exportCsvZip());
    const zipNames = Object.keys(zip.files)
      .filter((name) => !zip.files[name].dir)
      .sort();
    expect(zipNames).toEqual(expectedTables.map((table) => `${table}.csv`).sort());

    let allCsv = "";
    for (const table of expectedTables) {
      const file = zip.file(`${table}.csv`);
      expect(file, `${table}.csv exists`).toBeTruthy();
      const text = await file!.async("string");
      allCsv += text;
      const rows = parseCsv(text);
      const expectedColumns = await exportMod.exportTableColumns(table);
      expect(rows[0], `${table} csv header`).toEqual(expectedColumns);
      expect(rows.length - 1, `${table} csv row count`).toBe(countRows(sqlite, table));
    }
    expect(allCsv).not.toContain(TOKEN_SECRET);
    expect(allCsv).not.toContain(PUSH_AUTH_SECRET);
    expect(allCsv).not.toContain("p256dh-key-material");

    const txCsv = await zip.file("transactions.csv")!.async("string");
    const txRows = parseCsv(txCsv);
    const amountIndex = txRows[0].indexOf("amount_paise");
    expect(amountIndex).toBeGreaterThanOrEqual(0);
    const amounts = txRows.slice(1).map((row) => row[amountIndex]);
    for (const amount of amounts) expect(amount).toMatch(/^\d+$/);
    expect(amounts.sort()).toEqual(["123456", "9000000"]);
    const noteIndex = txRows[0].indexOf("note");
    expect(txRows.slice(1).some((row) => row[noteIndex].includes("newline"))).toBe(true);
  });
});

describe("backup round trip", () => {
  it("backup copied to a fresh path preserves counts and totals", async () => {
    const sqlite = dbMod.sqlite;
    const source = snapshot(sqlite);
    const result = await backupsMod.runBackup(new Date("2026-12-21T10:00:00Z"));
    expect(fs.existsSync(result.path)).toBe(true);
    expect(result.size).toBeGreaterThan(0);

    const freshPath = path.join(tmpDir, "fresh", "restored.db");
    fs.mkdirSync(path.dirname(freshPath), { recursive: true });
    fs.copyFileSync(result.path, freshPath);

    const restored = new Database(freshPath, { readonly: true });
    try {
      const integrity = restored.pragma("integrity_check") as Array<{ integrity_check: string }>;
      expect(integrity[0].integrity_check).toBe("ok");
      const restoredSnapshot = snapshot(restored);
      expect(restoredSnapshot).toEqual(source);
      expect(restoredSnapshot.tables.transactions).toBe(2);
      expect(restoredSnapshot.totals).toEqual(source.totals);
      // Full backups keep the integration token so a restore stays connected.
      const tokenRow = restored
        .prepare("SELECT tokens_encrypted FROM integrations WHERE provider = ?")
        .get("google_calendar") as { tokens_encrypted: string };
      expect(tokenRow.tokens_encrypted).toBe(TOKEN_SECRET);
    } finally {
      restored.close();
    }
  });
});
