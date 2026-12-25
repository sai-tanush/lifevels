import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-bank-import-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

let dbMod: typeof import("@/server/db/client");
let schema: typeof import("@/server/db/schema");
let accounts: typeof import("@/server/services/accounts");
let parseMod: typeof import("@/server/services/bank-statements/parse");
let fixtures: typeof import("@/server/services/bank-statements/fixtures");
let importMod: typeof import("@/server/services/ingest/import");
let rulesMod: typeof import("@/server/services/ingest/rules");

const CATEGORY_SEED: Array<{
  name: string;
  type: "income" | "expense";
  icon: string;
  color: "gray" | "red" | "green" | "blue" | "pink" | "yellow" | "purple" | "orange";
}> = [
  { name: "Salary", type: "income", icon: "banknote", color: "green" },
  { name: "Freelance", type: "income", icon: "laptop", color: "blue" },
  { name: "Interest", type: "income", icon: "percent", color: "yellow" },
  { name: "Other", type: "income", icon: "circle", color: "gray" },
  { name: "Food", type: "expense", icon: "utensils", color: "red" },
  { name: "Groceries", type: "expense", icon: "shopping-basket", color: "green" },
  { name: "Transport", type: "expense", icon: "car", color: "blue" },
  { name: "Shopping", type: "expense", icon: "shopping-bag", color: "pink" },
  { name: "Bills & Utilities", type: "expense", icon: "receipt", color: "yellow" },
  { name: "Subscriptions", type: "expense", icon: "repeat", color: "purple" },
  { name: "Investments/SIP", type: "expense", icon: "trending-up", color: "green" },
  { name: "Other", type: "expense", icon: "circle", color: "gray" },
];

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  dbMod = await import("@/server/db/client");
  schema = await import("@/server/db/schema");
  accounts = await import("@/server/services/accounts");
  parseMod = await import("@/server/services/bank-statements/parse");
  fixtures = await import("@/server/services/bank-statements/fixtures");
  importMod = await import("@/server/services/ingest/import");
  rulesMod = await import("@/server/services/ingest/rules");
  for (const category of CATEGORY_SEED) {
    dbMod.db
      .insert(schema.finCategories)
      .values(category)
      .onConflictDoNothing()
      .run();
  }
});

beforeEach(() => {
  dbMod.db.delete(schema.transactions).run();
  dbMod.db.delete(schema.finTransfers).run();
  dbMod.db.delete(schema.categorizeRules).run();
  dbMod.db.delete(schema.finAccounts).run();
});

afterAll(() => {
  dbMod.sqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function setupAccounts() {
  const hdfc = await accounts.createAccount({
    name: "HDFC Savings",
    type: "savings",
    institution: "HDFC Bank",
    last4: "4321",
    openingBalancePaise: 5_000_000,
    openingDate: "2025-04-01",
    color: "blue",
    note: null,
  });
  const sbi = await accounts.createAccount({
    name: "SBI Savings",
    type: "savings",
    institution: "State Bank of India",
    last4: "9876",
    openingBalancePaise: 100_000,
    openingDate: "2025-04-01",
    color: "green",
    note: null,
  });
  const card = await accounts.createAccount({
    name: "Platinum Card",
    type: "credit_card",
    institution: "Synthetic Bank",
    last4: "5555",
    openingBalancePaise: 0,
    openingDate: "2025-04-01",
    color: "red",
    note: null,
  });
  return { hdfc, sbi, card };
}

function categoryName(id: string | null): string | null {
  if (!id) return null;
  return (
    dbMod.db
      .select()
      .from(schema.finCategories)
      .all()
      .find((category) => category.id === id)?.name ?? null
  );
}

function sourceFor(statement: ReturnType<typeof parseMod.parseStatement>) {
  return {
    bank: statement.bank,
    bankName: statement.bankName,
    from: statement.from,
    to: statement.to,
    openingPaise: statement.openingPaise ?? null,
    closingPaise: statement.closingPaise ?? null,
    unreadable: statement.unreadable,
  };
}

function toCommitRows(rows: Awaited<ReturnType<typeof importMod.previewImport>>["rows"]) {
  return rows.map((row) => ({
    date: row.date,
    narration: row.narration,
    amountPaise: row.amountPaise,
    type: row.type,
    categoryId: row.categoryId,
    importKey: row.importKey,
    mode: (row.transfer?.candidate ? "transfer" : "transaction") as "transfer" | "transaction",
    otherAccountId: row.transfer?.otherAccountId ?? null,
  }));
}

describe("bank statement import into the user database", () => {
  it("previews categories, transfer candidates and the balance check", async () => {
    const { hdfc, sbi, card } = await setupAccounts();
    const statement = parseMod.parseStatement(fixtures.SYNTHETIC_HDFC_STATEMENT);
    const preview = await importMod.previewImport({
      accountId: hdfc.id,
      rows: statement.rows,
      source: sourceFor(statement),
    });

    expect(preview.summary).toEqual({
      newCount: 4,
      duplicateCount: 0,
      possibleDuplicateCount: 0,
      transferCount: 2,
      unreadableCount: 0,
    });
    expect(categoryName(preview.rows[0].categoryId)).toBe("Food");
    expect(categoryName(preview.rows[1].categoryId)).toBe("Salary");
    expect(categoryName(preview.rows[2].categoryId)).toBe("Transport");
    expect(categoryName(preview.rows[3].categoryId)).toBe("Groceries");
    expect(preview.rows[4].transfer).toMatchObject({
      candidate: true,
      reason: "other_account",
      otherAccountId: sbi.id,
    });
    expect(preview.rows[5].transfer).toMatchObject({
      candidate: true,
      reason: "card_bill",
      otherAccountId: card.id,
    });
    expect(preview.balance).toMatchObject({
      statementClosingPaise: 5_818_950,
      lifevelsBalancePaise: 5_000_000,
      asOf: "2025-04-30",
      matches: false,
    });
  });

  it("commits in one transaction, updates balances and dedupes on re-import", async () => {
    const { hdfc, sbi, card } = await setupAccounts();
    const statement = parseMod.parseStatement(fixtures.SYNTHETIC_HDFC_STATEMENT);
    const preview = await importMod.previewImport({
      accountId: hdfc.id,
      rows: statement.rows,
      source: sourceFor(statement),
    });
    const rows = toCommitRows(preview.rows);

    const result = await importMod.commitImport({ accountId: hdfc.id, rows });
    expect(result).toEqual({
      importedTransactions: 4,
      importedTransfers: 2,
      duplicatesSkipped: 0,
      accountBalancePaise: 5_818_950,
    });

    const txns = dbMod.db.select().from(schema.transactions).all();
    expect(txns).toHaveLength(4);
    expect(txns.every((txn) => Boolean(txn.importKey))).toBe(true);
    expect(txns.every((txn) => txn.accountId === hdfc.id)).toBe(true);
    expect(new Set(txns.map((txn) => txn.note)).has("UPI-SWIGGY-swiggy@icici-1234567890")).toBe(
      true,
    );

    const transfers = dbMod.db.select().from(schema.finTransfers).all();
    expect(transfers).toHaveLength(2);
    const toSbi = transfers.find((transfer) => transfer.toAccountId === sbi.id);
    const toCard = transfers.find((transfer) => transfer.toAccountId === card.id);
    expect(toSbi).toMatchObject({
      fromAccountId: hdfc.id,
      amountPaise: 1_000_000,
      date: "2025-04-05",
    });
    expect(toCard).toMatchObject({
      fromAccountId: hdfc.id,
      amountPaise: 500_000,
      date: "2025-04-06",
    });
    expect(transfers.every((transfer) => Boolean(transfer.importKey))).toBe(true);

    expect((await accounts.getAccountBalance(hdfc.id))?.balancePaise).toBe(5_818_950);
    expect((await accounts.getAccountBalance(sbi.id))?.balancePaise).toBe(1_100_000);
    expect((await accounts.getAccountBalance(card.id))?.balancePaise).toBe(500_000);

    const secondPreview = await importMod.previewImport({
      accountId: hdfc.id,
      rows: statement.rows,
      source: sourceFor(statement),
    });
    expect(secondPreview.summary).toEqual({
      newCount: 0,
      duplicateCount: 6,
      possibleDuplicateCount: 0,
      transferCount: 0,
      unreadableCount: 0,
    });
    expect(secondPreview.rows.every((row) => row.status === "duplicate")).toBe(true);
    expect(secondPreview.balance.matches).toBe(true);

    const secondCommit = await importMod.commitImport({ accountId: hdfc.id, rows });
    expect(secondCommit).toMatchObject({
      importedTransactions: 0,
      importedTransfers: 0,
      duplicatesSkipped: 6,
    });
    expect(dbMod.db.select().from(schema.transactions).all()).toHaveLength(4);
    expect(dbMod.db.select().from(schema.finTransfers).all()).toHaveLength(2);
  });

  it("imports a transfer candidate overridden to a normal transaction", async () => {
    const { hdfc } = await setupAccounts();
    const statement = parseMod.parseStatement(fixtures.SYNTHETIC_HDFC_STATEMENT);
    const preview = await importMod.previewImport({
      accountId: hdfc.id,
      rows: statement.rows,
      source: sourceFor(statement),
    });
    const cardPayment = preview.rows[5];
    const result = await importMod.commitImport({
      accountId: hdfc.id,
      rows: [
        {
          date: cardPayment.date,
          narration: cardPayment.narration,
          amountPaise: cardPayment.amountPaise,
          type: cardPayment.type,
          categoryId: cardPayment.categoryId,
          importKey: cardPayment.importKey,
          mode: "transaction",
          otherAccountId: null,
        },
      ],
    });
    expect(result).toMatchObject({
      importedTransactions: 1,
      importedTransfers: 0,
      duplicatesSkipped: 0,
    });
    expect(dbMod.db.select().from(schema.transactions).all()).toHaveLength(1);
    expect(dbMod.db.select().from(schema.finTransfers).all()).toHaveLength(0);
  });

  it("flags possible duplicates of manual transactions", async () => {
    const { hdfc } = await setupAccounts();
    dbMod.db
      .insert(schema.transactions)
      .values({
        date: "2025-04-01",
        amountPaise: 25_000,
        type: "expense",
        categoryId: null,
        account: "HDFC Savings",
        accountId: hdfc.id,
        pocketId: null,
        note: "Manual coffee",
        recurringId: null,
        importKey: null,
      })
      .run();
    const statement = parseMod.parseStatement(fixtures.SYNTHETIC_HDFC_STATEMENT);
    const preview = await importMod.previewImport({
      accountId: hdfc.id,
      rows: statement.rows,
      source: sourceFor(statement),
    });
    expect(preview.rows[0].status).toBe("possible_duplicate");
    expect(preview.rows[1].status).toBe("new");
    expect(preview.summary).toMatchObject({
      newCount: 3,
      possibleDuplicateCount: 1,
      transferCount: 2,
      duplicateCount: 0,
    });
  });

  it("lets user rules override built-in categories and manages rules", async () => {
    const { hdfc } = await setupAccounts();
    const shoppingId = dbMod.db
      .select()
      .from(schema.finCategories)
      .all()
      .find((category) => category.name === "Shopping")!.id;
    const created = await rulesMod.createCategorizeRule({
      pattern: "SYNTHETIC LABS",
      match: "contains",
      categoryId: shoppingId,
    });
    expect(await rulesMod.listCategorizeRules()).toHaveLength(1);

    const statement = parseMod.parseStatement(fixtures.SYNTHETIC_HDFC_STATEMENT);
    const rows = statement.rows;
    const preview = await importMod.previewImport({
      accountId: hdfc.id,
      rows,
      source: sourceFor(statement),
    });
    expect(preview.rows[1].categoryId).toBe(shoppingId);

    await rulesMod.updateCategorizeRule(created.id, {
      pattern: "groww sip",
      match: "starts_with",
      categoryId: shoppingId,
    });
    const afterUpdate = await importMod.previewImport({
      accountId: hdfc.id,
      rows,
      source: sourceFor(statement),
    });
    expect(categoryName(afterUpdate.rows[1].categoryId)).toBe("Salary");

    await rulesMod.deleteCategorizeRule(created.id);
    expect(await rulesMod.listCategorizeRules()).toHaveLength(0);
  });
});
