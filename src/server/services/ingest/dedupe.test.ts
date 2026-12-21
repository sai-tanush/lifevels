import { describe, expect, it } from "vitest";
import { assignImportKeys, importKey } from "./dedupe";

describe("importKey", () => {
  it("is stable for the same row and ignores case and extra spaces", () => {
    const base = {
      accountId: "acct-1",
      date: "2025-04-01",
      amountPaise: 25000,
      type: "expense" as const,
      narration: "UPI-SWIGGY-swiggy@icici",
    };
    expect(importKey(base)).toBe(importKey({ ...base }));
    expect(importKey({ ...base, narration: "  upi-swiggy-swiggy@icici " })).toBe(importKey(base));
    expect(importKey({ ...base, reference: "REF 123" })).toBe(
      importKey({ ...base, reference: "ref   123" }),
    );
  });

  it("changes when any key part changes", () => {
    const base = {
      accountId: "acct-1",
      date: "2025-04-01",
      amountPaise: 25000,
      type: "expense" as const,
      narration: "UPI-SWIGGY",
    };
    const key = importKey(base);
    expect(importKey({ ...base, accountId: "acct-2" })).not.toBe(key);
    expect(importKey({ ...base, date: "2025-04-02" })).not.toBe(key);
    expect(importKey({ ...base, amountPaise: 25001 })).not.toBe(key);
    expect(importKey({ ...base, type: "income" })).not.toBe(key);
    expect(importKey({ ...base, narration: "UPI-UBER" })).not.toBe(key);
    expect(importKey({ ...base, reference: "REF1" })).not.toBe(importKey({ ...base, reference: "REF2" }));
  });
});

describe("assignImportKeys", () => {
  const row = (narration: string, amountPaise = 25000) => ({
    accountId: "acct-1",
    date: "2025-04-01",
    amountPaise,
    type: "expense" as const,
    narration,
  });

  it("marks rows whose key already exists as duplicates", () => {
    const existing = new Set([importKey(row("UPI-SWIGGY"))]);
    const [duplicate, fresh] = assignImportKeys([row("UPI-SWIGGY"), row("UPI-UBER")], {
      existingKeys: existing,
      manualTransactions: [],
    });
    expect(duplicate).toMatchObject({ duplicate: true, possibleDuplicate: false });
    expect(fresh).toMatchObject({ duplicate: false, possibleDuplicate: false });
  });

  it("gives repeated identical rows in one batch distinct stable keys", () => {
    const results = assignImportKeys([row("UPI-COFFEE"), row("UPI-COFFEE")], {
      existingKeys: new Set(),
      manualTransactions: [],
    });
    expect(results[0].importKey).not.toBe(results[1].importKey);
    expect(results[1].importKey).toBe(`${results[0].importKey}-2`);
    expect(results.every((result) => !result.duplicate)).toBe(true);

    const reimport = assignImportKeys([row("UPI-COFFEE"), row("UPI-COFFEE")], {
      existingKeys: new Set(results.map((result) => result.importKey)),
      manualTransactions: [],
    });
    expect(reimport.every((result) => result.duplicate)).toBe(true);
  });

  it("flags a manual transaction with the same date, amount, type and account", () => {
    const manualTransactions = [
      {
        accountId: "acct-1",
        date: "2025-04-01",
        amountPaise: 25000,
        type: "expense" as const,
        importKey: null,
      },
    ];
    const [same, otherAccount, otherType, imported] = assignImportKeys(
      [
        { ...row("UPI-COFFEE"), accountId: "acct-1" },
        { ...row("UPI-TEA"), accountId: "acct-2" },
        { ...row("UPI-JUICE"), type: "income" as const },
        row("UPI-SNACK"),
      ],
      {
        existingKeys: new Set(),
        manualTransactions: [
          ...manualTransactions,
          {
            accountId: "acct-1",
            date: "2025-04-01",
            amountPaise: 25000,
            type: "expense" as const,
            importKey: "already-imported",
          },
        ],
      },
    );
    expect(same.possibleDuplicate).toBe(true);
    expect(otherAccount.possibleDuplicate).toBe(false);
    expect(otherType.possibleDuplicate).toBe(false);
    expect(imported.possibleDuplicate).toBe(true);
    expect(imported.duplicate).toBe(false);
  });

  it("does not flag a duplicate row as a possible duplicate", () => {
    const manualTransactions = [
      {
        accountId: "acct-1",
        date: "2025-04-01",
        amountPaise: 25000,
        type: "expense" as const,
        importKey: null,
      },
    ];
    const [result] = assignImportKeys([row("UPI-SWIGGY")], {
      existingKeys: new Set([importKey(row("UPI-SWIGGY"))]),
      manualTransactions,
    });
    expect(result).toMatchObject({ duplicate: true, possibleDuplicate: false });
  });
});
