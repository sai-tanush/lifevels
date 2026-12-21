import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-cas-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

let dbMod: typeof import("@/server/db/client");
let schema: typeof import("@/server/db/schema");
let casImport: typeof import("@/server/services/cas/import");
let casNav: typeof import("@/server/services/cas/nav");
let investments: typeof import("@/server/services/investments");
let parseMod: typeof import("@/server/services/cas/parse");
let fixtures: typeof import("@/server/services/cas/fixtures");

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  dbMod = await import("@/server/db/client");
  schema = await import("@/server/db/schema");
  casImport = await import("@/server/services/cas/import");
  casNav = await import("@/server/services/cas/nav");
  investments = await import("@/server/services/investments");
  parseMod = await import("@/server/services/cas/parse");
  fixtures = await import("@/server/services/cas/fixtures");
});

beforeEach(() => {
  dbMod.db.delete(schema.finTransfers).run();
  dbMod.db.delete(schema.invValuations).run();
  dbMod.db.delete(schema.invHoldings).run();
  dbMod.db.delete(schema.settings).run();
  delete process.env.AMFI_NAV_URL;
});

afterAll(() => {
  delete process.env.AMFI_NAV_URL;
  dbMod.sqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("CAS import into the user database", () => {
  it("previews, imports, and re-imports without duplicating transfers", async () => {
    const statement = parseMod.parseCas(fixtures.SYNTHETIC_CAMS_CAS_TEXT);

    const initialPreview = await casImport.previewCasStatement(statement);
    expect(initialPreview.totals).toMatchObject({
      newSchemes: 2,
      matchedSchemes: 0,
      transactionsToAdd: 6,
      duplicatesSkipped: 0,
      unreadableLines: 0,
    });
    expect(initialPreview.schemes[0]).toMatchObject({
      valuationDate: "2025-01-31",
      valuePaise: 3_397_213,
      match: { status: "new" },
    });

    const first = await casImport.importCasStatement(statement);
    expect(first).toEqual({
      newHoldings: 2,
      matchedHoldings: 0,
      addedTransactions: 6,
      duplicatesSkipped: 0,
      valuationsUpdated: 2,
      unreadableLines: 0,
    });

    const holdings = dbMod.db.select().from(schema.invHoldings).all();
    expect(holdings).toHaveLength(2);
    const equity = holdings.find((holding) => holding.amfiCode === "100101")!;
    expect(equity).toMatchObject({
      name: "Bluebird Focused Equity Fund - Direct Plan - Growth",
      type: "mutual_fund",
      platform: "Bluebird Mutual Fund",
      amfiCode: "100101",
      startDate: "2024-04-05",
    });

    const transfers = dbMod.db.select().from(schema.finTransfers).all();
    expect(transfers).toHaveLength(6);
    expect(transfers.every((transfer) => transfer.note === "From statement")).toBe(true);
    expect(new Set(transfers.map((transfer) => transfer.importKey)).size).toBe(6);
    const inbound = transfers.filter((transfer) => transfer.toHoldingId != null);
    const outbound = transfers.filter((transfer) => transfer.fromHoldingId != null);
    expect(inbound).toHaveLength(4);
    expect(outbound).toHaveLength(2);
    expect(inbound.every((transfer) => transfer.fromAccountId === null)).toBe(true);
    expect(outbound.every((transfer) => transfer.toAccountId === null)).toBe(true);
    expect(outbound.map((transfer) => transfer.amountPaise).sort((a, b) => a - b)).toEqual([
      150_000, 200_000,
    ]);

    const valuations = dbMod.db.select().from(schema.invValuations).all();
    expect(valuations).toHaveLength(2);
    expect(valuations.every((valuation) => valuation.date === "2025-01-31")).toBe(true);
    expect(valuations.every((valuation) => valuation.note === "CAS statement")).toBe(true);
    expect(valuations.map((valuation) => valuation.valuePaise).sort((a, b) => a - b)).toEqual([
      1_062_500, 3_397_213,
    ]);

    const unitsSetting = dbMod.db
      .select()
      .from(schema.settings)
      .all()
      .find((row) => row.key === casNav.casUnitsKey(equity.id));
    expect(unitsSetting?.value).toBe("138.323");

    const secondPreview = await casImport.previewCasStatement(statement);
    expect(secondPreview.totals).toMatchObject({
      newSchemes: 0,
      matchedSchemes: 2,
      transactionsToAdd: 0,
      duplicatesSkipped: 6,
    });

    const second = await casImport.importCasStatement(statement);
    expect(second).toMatchObject({
      newHoldings: 0,
      matchedHoldings: 2,
      addedTransactions: 0,
      duplicatesSkipped: 6,
      valuationsUpdated: 2,
    });
    expect(dbMod.db.select().from(schema.finTransfers).all()).toHaveLength(6);
    expect(dbMod.db.select().from(schema.invHoldings).all()).toHaveLength(2);

    // A newer statement adds only the new SIP and refreshes the same-date valuation.
    const newer = structuredClone(statement);
    newer.schemes[0].transactions.push({
      type: "sip",
      description: "SIP Purchase",
      date: "2025-01-05",
      amountPaise: 500_000,
      units: 20,
      nav: 250,
    });
    newer.schemes[0].units = 158.323;
    newer.schemes[0].nav = 246;
    newer.schemes[0].valuePaise = null;
    const third = await casImport.importCasStatement(newer);
    expect(third).toMatchObject({
      newHoldings: 0,
      matchedHoldings: 2,
      addedTransactions: 1,
      duplicatesSkipped: 6,
      valuationsUpdated: 2,
    });
    expect(dbMod.db.select().from(schema.finTransfers).all()).toHaveLength(7);
    const updatedValuations = dbMod.db
      .select()
      .from(schema.invValuations)
      .all()
      .filter((valuation) => valuation.holdingId === equity.id);
    expect(updatedValuations).toHaveLength(1);
    expect(updatedValuations[0].valuePaise).toBe(Math.round(158.323 * 246 * 100));
  });

  it("matches existing holdings by name or AMFI code and keeps their details", async () => {
    const existingByName = await investments.createHolding({
      name: "Bluebird Focused Equity Fund - Direct Plan - Growth",
      type: "mutual_fund",
      platform: "Groww",
      startDate: null,
      note: "My note",
    });
    const existingByCode = await investments.createHolding({
      name: "My liquid fund label",
      type: "mutual_fund",
      platform: null,
      startDate: null,
      note: null,
    });
    dbMod.db
      .update(schema.invHoldings)
      .set({ amfiCode: "100102" })
      .where(eq(schema.invHoldings.id, existingByCode.id))
      .run();

    const statement = parseMod.parseCas(fixtures.SYNTHETIC_CAMS_CAS_TEXT);
    const preview = await casImport.previewCasStatement(statement);
    expect(preview.totals).toMatchObject({ newSchemes: 0, matchedSchemes: 2 });
    expect(preview.schemes.map((scheme) => scheme.match.status)).toEqual(["matched", "matched"]);

    const result = await casImport.importCasStatement(statement);
    expect(result).toMatchObject({ newHoldings: 0, matchedHoldings: 2, addedTransactions: 6 });
    const holdings = dbMod.db.select().from(schema.invHoldings).all();
    expect(holdings).toHaveLength(2);
    const matched = holdings.find((holding) => holding.id === existingByName.id)!;
    expect(matched.platform).toBe("Groww");
    expect(matched.note).toBe("My note");
    expect(matched.amfiCode).toBe("100101");
    expect(holdings.find((holding) => holding.id === existingByCode.id)!.name).toBe(
      "My liquid fund label",
    );
  });

  it("imports a synthetic KFintech statement with the AMC as platform", async () => {
    const statement = parseMod.parseCas(fixtures.SYNTHETIC_KFINTECH_CAS_TEXT);
    const result = await casImport.importCasStatement(statement);
    expect(result).toMatchObject({
      newHoldings: 2,
      matchedHoldings: 0,
      addedTransactions: 4,
      valuationsUpdated: 2,
    });
    const holdings = dbMod.db.select().from(schema.invHoldings).all();
    expect(holdings.map((holding) => holding.platform)).toEqual([
      "Crescent Mutual Fund",
      "Crescent Mutual Fund",
    ]);
    const transfers = dbMod.db.select().from(schema.finTransfers).all();
    expect(transfers.filter((transfer) => transfer.fromHoldingId != null)).toHaveLength(1);
    expect(transfers.filter((transfer) => transfer.toHoldingId != null)).toHaveLength(3);
  });
});

describe("AMFI NAV refresh", () => {
  it("parses the latest NAV per scheme code from AMFI's file", () => {
    const navs = casNav.parseAmfiNav(fixtures.SYNTHETIC_AMFI_NAV_TEXT);
    expect(navs.get("100101")).toMatchObject({ nav: 246.75, date: "2025-02-21" });
    expect(navs.get("100102")).toMatchObject({ nav: 21.4, date: "2025-02-21" });
    expect(navs.get("200201")).toMatchObject({ nav: 216.25, date: "2025-02-21" });
    expect(navs.size).toBe(4);
  });

  it("does nothing while off, then values holdings from a local NAV fixture", async () => {
    await casImport.importCasStatement(parseMod.parseCas(fixtures.SYNTHETIC_CAMS_CAS_TEXT));
    const [equity] = dbMod.db
      .select()
      .from(schema.invHoldings)
      .all()
      .filter((holding) => holding.amfiCode === "100101");

    expect(await casNav.isNavRefreshEnabled()).toBe(false);
    let fetched = 0;
    const offResult = await casNav.refreshMutualFundNavs({
      fetchImpl: (async () => {
        fetched += 1;
        return new Response(fixtures.SYNTHETIC_AMFI_NAV_TEXT);
      }) as typeof fetch,
    });
    expect(offResult).toMatchObject({ enabled: false, updated: 0 });
    expect(fetched).toBe(0);

    await casNav.setNavRefreshEnabled(true);
    expect(await casNav.isNavRefreshEnabled()).toBe(true);

    // Add one holding with an unknown AMFI code to check skipped counting.
    const unknown = await investments.createHolding({
      name: "Synthetic unknown fund",
      type: "mutual_fund",
      platform: "Bluebird Mutual Fund",
      startDate: null,
      note: null,
    });
    dbMod.db
      .update(schema.invHoldings)
      .set({ amfiCode: "999999" })
      .where(eq(schema.invHoldings.id, unknown.id))
      .run();
    dbMod.db
      .insert(schema.settings)
      .values({ key: casNav.casUnitsKey(unknown.id), value: "10" })
      .run();

    const server = http.createServer((request, response) => {
      if (request.url !== "/NAVAll.txt") {
        response.writeHead(404);
        response.end("missing");
        return;
      }
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.end(fixtures.SYNTHETIC_AMFI_NAV_TEXT);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No local port");
    process.env.AMFI_NAV_URL = `http://127.0.0.1:${address.port}/NAVAll.txt`;
    try {
      const result = await casNav.refreshMutualFundNavs();
      expect(result).toMatchObject({ enabled: true, updated: 2, skipped: 1 });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      delete process.env.AMFI_NAV_URL;
    }

    const navDate = "2025-02-21";
    const latest = dbMod.db
      .select()
      .from(schema.invValuations)
      .all()
      .filter((valuation) => valuation.holdingId === equity.id && valuation.date === navDate);
    expect(latest).toHaveLength(1);
    expect(latest[0].note).toBe("AMFI NAV");
    expect(latest[0].valuePaise).toBe(Math.round(138.323 * 246.75 * 100));

    // The statement-date valuation is kept alongside the newer AMFI valuation.
    const statementValuation = dbMod.db
      .select()
      .from(schema.invValuations)
      .all()
      .find((valuation) => valuation.holdingId === equity.id && valuation.date === "2025-01-31");
    expect(statementValuation?.valuePaise).toBe(3_397_213);
  });
});
