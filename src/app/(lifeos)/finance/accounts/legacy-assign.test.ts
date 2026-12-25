import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: () => void = () => {};
let dbMod: typeof import("@/server/db/client");
let schema: typeof import("@/server/db/schema");
let accounts: typeof import("@/server/services/accounts");
let finance: typeof import("@/server/services/finance");
let legacy: typeof import("./legacy-assign");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-accounts-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  (await import("@/server/db/migrate")).runMigrations();
  dbMod = await import("@/server/db/client");
  schema = await import("@/server/db/schema");
  accounts = await import("@/server/services/accounts");
  finance = await import("@/server/services/finance");
  legacy = await import("./legacy-assign");
  closeDb = () => dbMod.sqlite.close();
});

afterAll(() => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("assignLegacyTransactions", () => {
  it("maps legacy labels to existing and newly created accounts in one run", async () => {
    const bank = await accounts.createAccount({
      name: "Bank",
      type: "savings",
      institution: null,
      openingBalancePaise: 0,
      openingDate: "2027-01-01",
      color: "gray",
      note: null,
    });
    const base = {
      date: "2027-01-05",
      amountPaise: 1_000,
      type: "expense" as const,
      categoryId: null,
      note: null,
      pocketId: null,
    };
    await finance.createTransaction({ ...base, account: "Old Cash", accountId: null });
    await finance.createTransaction({ ...base, account: "Old Cash", accountId: null });
    await finance.createTransaction({ ...base, account: "Old UPI", accountId: null });
    await dbMod.db
      .insert(schema.transactions)
      .values({
        date: "2027-01-06",
        amountPaise: 500,
        type: "expense",
        account: null,
        accountId: null,
      });

    const result = await legacy.assignLegacyTransactions(
      [
        { label: "Old Cash", accountId: bank.id, newAccountName: null },
        { label: "Old UPI", accountId: null, newAccountName: "UPI Wallet" },
        { label: "", accountId: null, newAccountName: "No label" },
      ],
      "2027-01-06",
    );

    expect(result).toEqual({ assigned: 4, createdAccounts: 2 });

    const all = await accounts.listAccounts({ includeArchived: true });
    const wallet = all.find((account) => account.name === "UPI Wallet");
    expect(wallet).toBeTruthy();

    const rows = await dbMod.db.select().from(schema.transactions);
    expect(rows.every((row) => row.accountId !== null)).toBe(true);
    const cashRows = rows.filter((row) => row.note === null && row.account === "Bank");
    expect(cashRows).toHaveLength(2);
    expect(cashRows.every((row) => row.accountId === bank.id)).toBe(true);
  });
});
