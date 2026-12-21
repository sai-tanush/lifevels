import { describe, expect, it } from "vitest";
import { isTestLoginEnabled } from "./test-login";

describe("isTestLoginEnabled", () => {
  it("is off unless E2E_TEST_LOGIN_SECRET is set", () => {
    expect(isTestLoginEnabled({})).toBe(false);
    expect(isTestLoginEnabled({ E2E_TEST_LOGIN_SECRET: "   " })).toBe(false);
  });

  it("is on outside production with a secret", () => {
    expect(isTestLoginEnabled({ E2E_TEST_LOGIN_SECRET: "secret" })).toBe(true);
    expect(
      isTestLoginEnabled({ E2E_TEST_LOGIN_SECRET: "secret", NODE_ENV: "development" }),
    ).toBe(true);
  });

  it("refuses production unless E2E_ALLOW_TEST_LOGIN=1", () => {
    expect(isTestLoginEnabled({ E2E_TEST_LOGIN_SECRET: "secret", NODE_ENV: "production" })).toBe(
      false,
    );
    expect(
      isTestLoginEnabled({
        E2E_TEST_LOGIN_SECRET: "secret",
        NODE_ENV: "production",
        E2E_ALLOW_TEST_LOGIN: "0",
      }),
    ).toBe(false);
    expect(
      isTestLoginEnabled({
        E2E_TEST_LOGIN_SECRET: "secret",
        NODE_ENV: "production",
        E2E_ALLOW_TEST_LOGIN: "1",
      }),
    ).toBe(true);
  });
});
