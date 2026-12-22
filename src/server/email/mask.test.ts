import { describe, expect, it } from "vitest";
import { maskEmail } from "./mask";

describe("maskEmail", () => {
  it("keeps the first local character and the domain", () => {
    expect(maskEmail("jane@gmail.com")).toBe("j***@gmail.com");
    expect(maskEmail("  a@example.com ")).toBe("a***@example.com");
  });

  it("handles values without a usable address", () => {
    expect(maskEmail("")).toBe("***");
    expect(maskEmail("not-an-email")).toBe("***");
    expect(maskEmail("@example.com")).toBe("***");
    expect(maskEmail("jane@")).toBe("***");
  });
});
