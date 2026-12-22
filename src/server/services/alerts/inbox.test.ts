import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AlertEmailInput } from "./types";
import type { AlertContext } from "./inbox";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-alert-inbox-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type DbClientModule = typeof import("@/server/db/client");
type SchemaModule = typeof import("@/server/db/schema");
type AccountsModule = typeof import("@/server/services/accounts");
type InboxModule = typeof import("./inbox");
type FixturesModule = typeof import("./fixtures");
type ParseModule = typeof import("./parse");
type MappingModule = typeof import("./mapping");
type ImportModule = typeof import("@/server/services/ingest/import");

let dbMod: DbClientModule;
let schema: SchemaModule;
let accounts: AccountsModule;
let inbox: InboxModule;
let fixtures: FixturesModule;
let parseMod: ParseModule;
let mapping: MappingModule;
let importMod: ImportModule;

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  dbMod = await import("@/server/db/client");
  schema = await import("@/server/db/schema");
  accounts = await import("@/server/services/accounts");
  inbox = await import("./inbox");
  fixtures = await import("./fixtures");
  parseMod = await import("./parse");
  mapping = await import("./mapping");
  importMod = await import("@/server/services/ingest/import");
  const { seedDefaultsOnFirstBoot } = await import("@/server/db/seed");
  seedDefaultsOnFirstBoot(dbMod.db);
});

beforeEach(() => {
  dbMod.db.delete(schema.alertInbox).run();
  dbMod.db.delete(schema.transactions).run();
  dbMod.db.delete(schema.finTransfers).run();
  dbMod.db.delete(schema.categorizeRules).run();
  dbMod.db.delete(schema.finAccounts).run();
});

afterAll(() => {
  try {
    dbMod.sqlite?.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function categoryId(name: string): string {
  const row = dbMod.db
    .select()
    .from(schema.finCategories)
    .all()
    .find((category) => category.name === name);
  if (!row) throw new Error(`Missing category ${name}`);
  return row.id;
}

async function setupAccounts() {
  const hdfc = await accounts.createAccount({
    name: "Alert Test Savings",
    type: "savings",
    institution: "HDFC Bank",
    last4: "4321",
    openingBalancePaise: 5_000_000,
    openingDate: "2026-01-01",
    color: "blue",
    note: null,
  });
  const card = await accounts.createAccount({
    name: "Alert Test Card",
    type: "credit_card",
    institution: "HDFC Bank",
    last4: "5555",
    openingBalancePaise: 0,
    openingDate: "2026-01-01",
    color: "red",
    note: null,
  });
  return { hdfc, card };
}

async function insertFixtureAlert(
  input: AlertEmailInput,
  options: { messageId?: string; context?: AlertContext } = {},
) {
  const context = options.context ?? (await inbox.loadAlertContext());
  const parsed = parseMod.parseAlertEmail(input);
  const row = inbox.prepareAlertRow({
    messageId: options.messageId ?? input.messageId ?? randomUUID(),
    receivedAt: input.receivedAt,
    sender: input.from,
    subject: input.subject,
    parsed,
    context,
  });
  const inserted = await inbox.insertAlertRow(row);
  if (!inserted.id) throw new Error("Alert was not inserted.");
  return { id: inserted.id, row, parsed, context };
}

describe("alert account mapping and preparation", () => {
  it("maps last 4 digits to an active account only", () => {
    const list = [
      { id: "old", name: "Old", type: "savings", last4: "1234", archived: true },
      { id: "active", name: "Active", type: "savings", last4: "1234", archived: false },
      { id: "other", name: "Other", type: "savings", last4: "9999", archived: false },
    ];
    expect(mapping.findAccountByLast4(list, "1234")?.id).toBe("active");
    expect(mapping.findAccountByLast4(list, "9999")?.id).toBe("other");
    expect(mapping.findAccountByLast4(list, "0000")).toBeNull();
    expect(mapping.findAccountByLast4(list, "123")).toBeNull();
  });

  it("auto-maps account and category, and keeps only the subject for unreadable alerts", async () => {
    const { hdfc } = await setupAccounts();
    const context = await inbox.loadAlertContext();
    const parsed = parseMod.parseAlertEmail(fixtures.HDFC_UPI_ALERT);
    const prepared = inbox.prepareAlertRow({
      messageId: "m-1",
      receivedAt: fixtures.HDFC_UPI_ALERT.receivedAt,
      sender: fixtures.HDFC_UPI_ALERT.from,
      subject: fixtures.HDFC_UPI_ALERT.subject,
      parsed,
      context,
    });
    expect(prepared).toMatchObject({
      accountId: hdfc.id,
      categoryId: categoryId("Food"),
      amountPaise: 45_000,
      type: "expense",
      txnDate: "2026-12-01",
      bank: "hdfc",
      sender: "alerts@hdfcbank.net",
    });
    expect(JSON.stringify(prepared)).not.toContain("Dear Customer");

    const unreadable = inbox.prepareAlertRow({
      messageId: "m-2",
      receivedAt: fixtures.UNREADABLE_ALERT.receivedAt,
      sender: fixtures.UNREADABLE_ALERT.from,
      subject: fixtures.UNREADABLE_ALERT.subject,
      parsed: parseMod.parseAlertEmail(fixtures.UNREADABLE_ALERT),
      context,
    });
    expect(unreadable).toMatchObject({
      amountPaise: null,
      type: null,
      accountId: null,
      categoryId: null,
      narration: fixtures.UNREADABLE_ALERT.subject,
    });
  });
});

describe("accepting alerts", () => {
  it("creates a normal transaction with no import key and later statement import flags it as a possible duplicate", async () => {
    const { hdfc } = await setupAccounts();
    const { id, row, parsed } = await insertFixtureAlert(fixtures.HDFC_UPI_ALERT);
    const result = await inbox.acceptAlert(id);
    expect(result.kind).toBe("transaction");

    const txns = dbMod.db.select().from(schema.transactions).all();
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({
      amountPaise: 45_000,
      type: "expense",
      accountId: hdfc.id,
      categoryId: categoryId("Food"),
      importKey: null,
      date: "2026-12-01",
    });
    expect(txns[0].id).toBe(result.id);
    expect(txns[0].note).toContain("syntheticcafe@icici");

    const [alert] = dbMod.db.select().from(schema.alertInbox).all();
    expect(alert).toMatchObject({
      status: "accepted",
      transactionId: result.id,
      accountId: hdfc.id,
    });

    const preview = await importMod.previewImport({
      accountId: hdfc.id,
      rows: [
        {
          date: row.txnDate!,
          amountPaise: row.amountPaise!,
          type: row.type!,
          narration: row.narration,
          reference: parsed?.txn.reference,
          accountHint: parsed?.txn.accountHint,
        },
      ],
    });
    expect(preview.rows[0].status).toBe("possible_duplicate");
    expect(preview.summary).toMatchObject({
      newCount: 0,
      possibleDuplicateCount: 1,
      duplicateCount: 0,
    });
  });

  it("turns card-bill alerts into transfers using shared transfer detection", async () => {
    const { hdfc, card } = await setupAccounts();
    const { id, context } = await insertFixtureAlert(fixtures.HDFC_CARD_BILL_ALERT);
    const rows = await inbox.listPendingAlerts();
    expect(rows[0].transfer).toMatchObject({
      candidate: true,
      reason: "card_bill",
      otherAccountId: card.id,
      otherAccountName: card.name,
    });

    const result = await inbox.acceptAlert(id);
    expect(result.kind).toBe("transfer");
    expect(dbMod.db.select().from(schema.transactions).all()).toHaveLength(0);
    const transfers = dbMod.db.select().from(schema.finTransfers).all();
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({
      fromAccountId: hdfc.id,
      toAccountId: card.id,
      amountPaise: 500_000,
      date: "2026-12-09",
      importKey: null,
    });
    expect(transfers[0].id).toBe(result.id);
    const [alert] = dbMod.db.select().from(schema.alertInbox).all();
    expect(alert).toMatchObject({
      status: "accepted",
      transactionId: result.id,
      categoryId: null,
    });
    expect(context.accounts.length).toBe(2);
  });

  it("applies edited account, category, date, type, amount and narration before accepting", async () => {
    const { hdfc } = await setupAccounts();
    const { id } = await insertFixtureAlert(fixtures.HDFC_UPI_ALERT);
    const shoppingId = categoryId("Shopping");
    await inbox.updateAlert(id, {
      accountId: hdfc.id,
      categoryId: shoppingId,
      txnDate: "2026-12-11",
      amountPaise: 12_345,
      type: "expense",
      narration: "UPI-EDITED SHOP-edited@ybl",
    });
    const result = await inbox.acceptAlert(id, {
      accountId: hdfc.id,
      categoryId: shoppingId,
      txnDate: "2026-12-11",
      amountPaise: 12_345,
      type: "expense",
      narration: "UPI-EDITED SHOP-edited@ybl",
    });
    expect(result.kind).toBe("transaction");
    const [txn] = dbMod.db.select().from(schema.transactions).all();
    expect(txn).toMatchObject({
      amountPaise: 12_345,
      categoryId: shoppingId,
      date: "2026-12-11",
      note: "UPI-EDITED SHOP-edited@ybl",
      importKey: null,
    });
  });

  it("ignores alerts and keeps them out of transactions", async () => {
    await setupAccounts();
    const { id } = await insertFixtureAlert(fixtures.HDFC_UPI_ALERT);
    await inbox.ignoreAlert(id);
    const [alert] = dbMod.db.select().from(schema.alertInbox).all();
    expect(alert.status).toBe("ignored");
    expect(dbMod.db.select().from(schema.transactions).all()).toHaveLength(0);
    await expect(inbox.ignoreAlert(id)).rejects.toThrow(/already handled/i);
  });

  it("accepts all readable mapped alerts and skips unreadable or unmapped ones", async () => {
    const { hdfc } = await setupAccounts();
    await insertFixtureAlert(fixtures.HDFC_UPI_ALERT, { messageId: "bulk-1" });
    await insertFixtureAlert(fixtures.GENERIC_ALERT, { messageId: "bulk-2" });
    await insertFixtureAlert(fixtures.UNREADABLE_ALERT, { messageId: "bulk-3" });
    const result = await inbox.acceptAllPendingAlerts();
    expect(result).toEqual({ accepted: 1, skipped: 2 });
    const alerts = dbMod.db.select().from(schema.alertInbox).all();
    expect(alerts.map((row) => [row.messageId, row.status])).toEqual(
      expect.arrayContaining([
        ["bulk-1", "accepted"],
        ["bulk-2", "pending"],
        ["bulk-3", "pending"],
      ]),
    );
    const txns = dbMod.db.select().from(schema.transactions).all();
    expect(txns).toHaveLength(1);
    expect(txns[0].accountId).toBe(hdfc.id);
  });

  it("applies an always-categorise rule to matching pending alerts", async () => {
    await setupAccounts();
    const first = await insertFixtureAlert(fixtures.HDFC_UPI_ALERT, { messageId: "rule-1" });
    const second = await insertFixtureAlert(fixtures.SBI_ALERT, { messageId: "rule-2" });
    const shoppingId = categoryId("Shopping");
    await inbox.updateAlert(first.id, {
      accountId: first.row.accountId,
      categoryId: null,
      txnDate: first.row.txnDate ?? undefined,
      amountPaise: first.row.amountPaise ?? undefined,
      type: "expense",
      narration: first.row.narration,
    });
    const updated = await inbox.applyRuleToPendingAlerts({
      pattern: "synthetic cafe",
      match: "contains",
      categoryId: shoppingId,
    });
    expect(updated).toBe(1);
    const rows = dbMod.db.select().from(schema.alertInbox).all();
    expect(rows.find((row) => row.id === first.id)?.categoryId).toBe(shoppingId);
    expect(rows.find((row) => row.id === second.id)?.categoryId).toBeNull();
    expect(inbox.suggestRulePattern("UPI-SYNTHETIC CAFE-syntheticcafe@icici")).toContain(
      "SYNTHETIC CAFE",
    );
  });
});
