import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import JSZip from "jszip";
import { SignJWT } from "jose";
import { test, expect } from "@playwright/test";
import { clearBackupThrottle, withE2eDb } from "./helpers";

const E2E_SESSION_SECRET = "e2e-session-secret-please-change-0123456789abcdef";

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

function e2eDbPath(): string {
  return path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
}

function liveTables(sqlite: Database.Database): string[] {
  return (
    sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>
  )
    .map((row) => row.name)
    .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("__drizzle"));
}

function snapshot(sqlite: Database.Database) {
  const tables = liveTables(sqlite);
  const tableCounts = Object.fromEntries(
    tables.map((table) => [
      table,
      (sqlite.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c,
    ]),
  );
  return {
    tableCounts,
    totals: {
      expensePaise: (
        sqlite
          .prepare(
            "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM transactions WHERE type = 'expense'",
          )
          .get() as { v: number }
      ).v,
      incomePaise: (
        sqlite
          .prepare(
            "SELECT COALESCE(SUM(amount_paise), 0) AS v FROM transactions WHERE type = 'income'",
          )
          .get() as { v: number }
      ).v,
      budgetsPaise: (
        sqlite.prepare("SELECT COALESCE(SUM(limit_paise), 0) AS v FROM budgets").get() as {
          v: number;
        }
      ).v,
      savingsPaise: (
        sqlite.prepare("SELECT COALESCE(SUM(amount_paise), 0) AS v FROM savings_entries").get() as {
          v: number;
        }
      ).v,
      xp: (sqlite.prepare("SELECT COALESCE(SUM(xp), 0) AS v FROM xp_events").get() as { v: number })
        .v,
    },
  };
}

test("export endpoints match database counts, keep paise and omit secrets", async ({ page }) => {
  const provider = `iter8-${Date.now()}`;
  const tokenSecret = `v1.iter8-secret-token-${Date.now()}`;
  const pushSecret = `iter8-push-auth-${Date.now()}`;
  const pushEndpoint = `https://push.example.test/${provider}`;

  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "INSERT INTO integrations (provider, tokens_encrypted, settings, updated_at) VALUES (?, ?, ?, ?)",
      )
      .run(
        provider,
        tokenSecret,
        JSON.stringify({ accountEmail: "iter8@example.com" }),
        Date.now(),
      );
    sqlite
      .prepare("INSERT INTO push_subscriptions (id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)")
      .run(provider, pushEndpoint, "iter8-p256dh-key", pushSecret);
  });

  try {
    const db = new Database(e2eDbPath(), { readonly: true });
    let tables: string[];
    let counts: Record<string, number>;
    let totals: {
      expensePaise: number;
      incomePaise: number;
      budgetsPaise: number;
      savingsPaise: number;
    };
    try {
      const snap = snapshot(db);
      tables = liveTables(db);
      counts = snap.tableCounts;
      totals = snap.totals;
    } finally {
      db.close();
    }

    const jsonResponse = await page.request.get("/api/export/json");
    expect(jsonResponse.status()).toBe(200);
    const jsonText = await jsonResponse.text();
    expect(jsonText).not.toContain(tokenSecret);
    expect(jsonText).not.toContain(pushSecret);
    const payload = JSON.parse(jsonText) as {
      app: string;
      tables: Record<string, Array<Record<string, unknown>>>;
    };
    expect(payload.app).toBe("Lifevels");
    expect(Object.keys(payload.tables).sort()).toEqual(tables);
    for (const table of tables) {
      expect(payload.tables[table].length, `${table} JSON rows`).toBe(counts[table]);
    }
    const integrationRows = payload.tables.integrations ?? [];
    const testIntegration = integrationRows.find((row) => row.provider === provider);
    expect(testIntegration).toBeTruthy();
    expect(Object.keys(testIntegration!)).not.toContain("tokensEncrypted");
    expect(Object.keys(testIntegration!)).not.toContain("tokens_encrypted");

    const txRows = payload.tables.transactions ?? [];
    for (const row of txRows) {
      expect(Number.isInteger(row.amount_paise), "transaction amount stays integer paise").toBe(
        true,
      );
    }
    const expensePaise = txRows
      .filter((row) => row.type === "expense")
      .reduce((sum, row) => sum + Number(row.amount_paise), 0);
    const incomePaise = txRows
      .filter((row) => row.type === "income")
      .reduce((sum, row) => sum + Number(row.amount_paise), 0);
    expect(expensePaise).toBe(totals.expensePaise);
    expect(incomePaise).toBe(totals.incomePaise);
    expect(
      (payload.tables.budgets ?? []).reduce((sum, row) => sum + Number(row.limit_paise), 0),
    ).toBe(totals.budgetsPaise);
    expect(
      (payload.tables.savings_entries ?? []).reduce(
        (sum, row) => sum + Number(row.amount_paise),
        0,
      ),
    ).toBe(totals.savingsPaise);

    const csvResponse = await page.request.get("/api/export/csv");
    expect(csvResponse.status()).toBe(200);
    const zip = await JSZip.loadAsync(await csvResponse.body());
    const zipNames = Object.keys(zip.files)
      .filter((name) => !zip.files[name].dir)
      .sort();
    expect(zipNames).toEqual(tables.map((table) => `${table}.csv`).sort());

    let allCsv = "";
    for (const table of tables) {
      const file = zip.file(`${table}.csv`);
      expect(file, `${table}.csv`).toBeTruthy();
      const text = await file!.async("string");
      allCsv += text;
      const rows = parseCsv(text);
      expect(rows.length - 1, `${table} CSV rows`).toBe(counts[table]);
    }
    expect(allCsv).not.toContain(tokenSecret);
    expect(allCsv).not.toContain(pushSecret);

    const txCsvRows = parseCsv(await zip.file("transactions.csv")!.async("string"));
    const amountIndex = txCsvRows[0].indexOf("amount_paise");
    const typeIndex = txCsvRows[0].indexOf("type");
    let csvExpense = 0;
    let csvIncome = 0;
    for (const row of txCsvRows.slice(1)) {
      const amount = row[amountIndex];
      expect(amount, "CSV money is integer paise").toMatch(/^\d+$/);
      if (row[typeIndex] === "expense") csvExpense += Number(amount);
      if (row[typeIndex] === "income") csvIncome += Number(amount);
    }
    expect(csvExpense).toBe(totals.expensePaise);
    expect(csvIncome).toBe(totals.incomePaise);
  } finally {
    withE2eDb((sqlite) => {
      sqlite.prepare("DELETE FROM integrations WHERE provider = ?").run(provider);
      sqlite.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(pushEndpoint);
    });
  }
});

async function waitForServer(url: string, child: ChildProcess, logs: () => string): Promise<void> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) {
      throw new Error(`Restored server exited early (${child.exitCode}): ${logs()}`);
    }
    try {
      const response = await fetch(`${url}/login`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Restored server did not start in time: ${logs()}`);
}

test("backup round trip preserves counts/totals and serves the restored DB on a fresh path", async ({
  page,
}) => {
  clearBackupThrottle();
  const stamp = Date.now();
  const catId = `iter8-cat-${stamp}`;
  const txExpenseId = `iter8-tx-e-${stamp}`;
  const txIncomeId = `iter8-tx-i-${stamp}`;
  const budgetId = `iter8-budget-${stamp}`;
  const goalId = `iter8-goal-${stamp}`;
  const savingId = `iter8-saving-${stamp}`;
  const workoutId = `iter8-workout-${stamp}`;
  const workoutSetId = `iter8-set-${stamp}`;
  const today = new Date().toISOString().slice(0, 10);

  withE2eDb((sqlite) => {
    sqlite
      .prepare("INSERT INTO fin_categories (id, name, type) VALUES (?, ?, ?)")
      .run(catId, `Iter8 ${stamp}`, "expense");
    const insertTx = sqlite.prepare(
      "INSERT INTO transactions (id, date, amount_paise, type, category_id, account, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    insertTx.run(txExpenseId, today, 123456, "expense", catId, "UPI", "iter8 expense");
    insertTx.run(txIncomeId, today, 9000000, "income", catId, "Bank", "iter8 income");
    sqlite
      .prepare("INSERT INTO budgets (id, category_id, month, limit_paise) VALUES (?, ?, ?, ?)")
      .run(budgetId, catId, today.slice(0, 7), 1500000);
    sqlite
      .prepare("INSERT INTO savings_goals (id, name, target_paise) VALUES (?, ?, ?)")
      .run(goalId, `Iter8 Goal ${stamp}`, 40000000);
    sqlite
      .prepare("INSERT INTO savings_entries (id, goal_id, date, amount_paise) VALUES (?, ?, ?, ?)")
      .run(savingId, goalId, today, 2500000);
    sqlite
      .prepare(
        "INSERT INTO workouts (id, date, type, duration_min, xp_awarded) VALUES (?, ?, ?, ?, ?)",
      )
      .run(workoutId, today, "strength", 45, 105);
    sqlite
      .prepare(
        "INSERT INTO workout_sets (id, workout_id, set_no, reps, weight_kg) VALUES (?, ?, ?, ?, ?)",
      )
      .run(workoutSetId, workoutId, 1, 8, 60);
  });

  try {
    const dbPath = e2eDbPath();
    const live = new Database(dbPath, { readonly: true });
    const liveSnapshot = snapshot(live);
    live.close();
    expect(liveSnapshot.totals.expensePaise).toBeGreaterThanOrEqual(123456);
    expect(liveSnapshot.totals.incomePaise).toBeGreaterThanOrEqual(9000000);
    expect(liveSnapshot.totals.budgetsPaise).toBeGreaterThanOrEqual(1500000);
    expect(liveSnapshot.totals.savingsPaise).toBeGreaterThanOrEqual(2500000);

    const backupResponse = await page.request.post("/api/backups");
    expect(backupResponse.status()).toBe(200);
    const backupBody = (await backupResponse.json()) as {
      ok: boolean;
      filename: string;
      size: number;
    };
    expect(backupBody.ok).toBe(true);
    expect(backupBody.filename).toMatch(/^planner-\d{4}-\d{2}-\d{2}\.db$/);
    expect(backupBody.size).toBeGreaterThan(0);

    const download = await page.request.get(
      `/api/backups/${encodeURIComponent(backupBody.filename)}`,
    );
    expect(download.status()).toBe(200);
    const bytes = await download.body();
    expect(bytes.byteLength).toBe(backupBody.size);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-roundtrip-"));
    const freshPath = path.join(tmpDir, "restored.db");
    fs.writeFileSync(freshPath, bytes);

    let child: ChildProcess | null = null;
    let serverLogs = "";
    try {
      const restored = new Database(freshPath, { readonly: true });
      try {
        const integrity = restored.pragma("integrity_check") as Array<{ integrity_check: string }>;
        expect(integrity[0].integrity_check).toBe("ok");
        expect(snapshot(restored)).toEqual(liveSnapshot);
      } finally {
        restored.close();
      }

      const port = Number(process.env.E2E_ROUNDTRIP_PORT ?? 4792);
      const baseUrl = `http://127.0.0.1:${port}`;
      child = spawn(
        process.execPath,
        [
          path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next"),
          "start",
          "-p",
          String(port),
        ],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            DATABASE_PATH: freshPath,
            BACKUP_DIR: path.join(tmpDir, "backups"),
            APP_PASSWORD: "e2e",
            SESSION_SECRET: E2E_SESSION_SECRET,
            NEXT_TELEMETRY_DISABLED: "1",
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      child.stdout?.on("data", (chunk) => {
        serverLogs += String(chunk);
      });
      child.stderr?.on("data", (chunk) => {
        serverLogs += String(chunk);
      });

      await waitForServer(baseUrl, child, () => serverLogs);

      // Multi-user: the restored server needs an owner account in its system
      // database, and the session token carries that user's id.
      const ownerId = "e2e-restored-owner";
      const systemDbPath = path.join(tmpDir, "restored.system.db");
      const systemDb = new Database(systemDbPath);
      try {
        systemDb
          .prepare(
            "INSERT INTO users (id, email, db_path, role, status) VALUES (?, ?, ?, 'owner', 'active')",
          )
          .run(ownerId, "owner@localhost", freshPath);
      } finally {
        systemDb.close();
      }

      const token = await new SignJWT({ email: "owner@localhost" })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(ownerId)
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode(E2E_SESSION_SECRET));

      const dashboard = await fetch(`${baseUrl}/dashboard`, {
        headers: { cookie: `planner_session=${token}` },
      });
      expect(dashboard.status).toBe(200);
      expect(await dashboard.text()).toContain("Dashboard");

      const restoredExportResponse = await fetch(`${baseUrl}/api/export/json`, {
        headers: { cookie: `planner_session=${token}` },
      });
      expect(restoredExportResponse.status).toBe(200);
      const restoredExport = (await restoredExportResponse.json()) as {
        tables: Record<string, Array<Record<string, unknown>>>;
      };
      const keyTables = [
        "areas",
        "goals",
        "tasks",
        "daily_entries",
        "tracker_logs",
        "transactions",
        "budgets",
        "savings_goals",
        "savings_entries",
        "workouts",
        "workout_sets",
        "fin_categories",
        "settings",
      ];
      for (const table of keyTables) {
        expect(restoredExport.tables[table]?.length, `${table} restored export rows`).toBe(
          liveSnapshot.tableCounts[table],
        );
      }
      const restoredExpense = (restoredExport.tables.transactions ?? [])
        .filter((row) => row.type === "expense")
        .reduce((sum, row) => sum + Number(row.amount_paise), 0);
      const restoredIncome = (restoredExport.tables.transactions ?? [])
        .filter((row) => row.type === "income")
        .reduce((sum, row) => sum + Number(row.amount_paise), 0);
      expect(restoredExpense).toBe(liveSnapshot.totals.expensePaise);
      expect(restoredIncome).toBe(liveSnapshot.totals.incomePaise);
      expect(
        (restoredExport.tables.budgets ?? []).reduce(
          (sum, row) => sum + Number(row.limit_paise),
          0,
        ),
      ).toBe(liveSnapshot.totals.budgetsPaise);
      expect(
        (restoredExport.tables.savings_entries ?? []).reduce(
          (sum, row) => sum + Number(row.amount_paise),
          0,
        ),
      ).toBe(liveSnapshot.totals.savingsPaise);
    } finally {
      if (child && child.exitCode == null) {
        child.kill("SIGTERM");
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            child?.kill("SIGKILL");
            resolve();
          }, 3000);
          child?.once("exit", () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } finally {
    withE2eDb((sqlite) => {
      sqlite.prepare("DELETE FROM workout_sets WHERE id = ?").run(workoutSetId);
      sqlite.prepare("DELETE FROM workouts WHERE id = ?").run(workoutId);
      sqlite.prepare("DELETE FROM savings_entries WHERE id = ?").run(savingId);
      sqlite.prepare("DELETE FROM savings_goals WHERE id = ?").run(goalId);
      sqlite.prepare("DELETE FROM budgets WHERE id = ?").run(budgetId);
      sqlite.prepare("DELETE FROM transactions WHERE id IN (?, ?)").run(txExpenseId, txIncomeId);
      sqlite.prepare("DELETE FROM fin_categories WHERE id = ?").run(catId);
    });
    clearBackupThrottle();
  }
});
