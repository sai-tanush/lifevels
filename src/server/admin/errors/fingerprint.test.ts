import { describe, expect, it } from "vitest";
import { fingerprint, normalizeFingerprintPart, topStackFrame } from "./fingerprint";

describe("fingerprint", () => {
  it("is stable across numbers and UUIDs in message and top frame", () => {
    const a = fingerprint(
      "route",
      "Error",
      "User 123 failed on 2026-01-01 for 550e8400-e29b-41d4-a716-446655440000",
      "at handler (/app/route.ts:12:34)",
    );
    const b = fingerprint(
      "ROUTE ",
      " error ",
      "User 999 failed on 2027-12-31 for 123e4567-e89b-12d3-a456-426614174000",
      "at handler (/app/route.ts:99:155)",
    );
    expect(a).toBe(b);
    expect(a).toHaveLength(40);
  });

  it("changes with source, name, message or top frame", () => {
    const base = fingerprint("route", "Error", "boom", "at a (/x.ts:1:1)");
    expect(fingerprint("client", "Error", "boom", "at a (/x.ts:1:1)")).not.toBe(base);
    expect(fingerprint("route", "TypeError", "boom", "at a (/x.ts:1:1)")).not.toBe(base);
    expect(fingerprint("route", "Error", "different", "at a (/x.ts:1:1)")).not.toBe(base);
    expect(fingerprint("route", "Error", "boom", "at b (/x.ts:1:1)")).not.toBe(base);
    expect(fingerprint("route", "Error", "boom")).not.toBe(base);
  });

  it("normalises hex addresses and whitespace", () => {
    expect(normalizeFingerprintPart("  Address 0xdeadbeef\tnext  ")).toBe(
      "address <hex> next",
    );
  });
});

describe("topStackFrame", () => {
  it("picks the first at-frame and falls back to a file:line line", () => {
    expect(
      topStackFrame("Error: boom\n    at run (/app/a.ts:12:3)\n    at other (/app/b.ts:1:1)"),
    ).toBe("at run (/app/a.ts:12:3)");
    expect(topStackFrame("Error: boom\n/app/a.ts:12:3")).toBe("/app/a.ts:12:3");
    expect(topStackFrame("")).toBe("");
  });
});
