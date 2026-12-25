import { afterEach, describe, expect, it } from "vitest";
import {
  isEmailAllowed,
  isGoogleSignInConfigured,
  parseAllowedEmails,
  resolveAppUrl,
  safeAdminNextPath,
  safeNextPath,
  signInErrorMessage,
  signInRedirectUri,
} from "./google-signin";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("allowed emails", () => {
  it("parses commas, spaces and case", () => {
    expect([...parseAllowedEmails(" Me@Gmail.com, friend@x.in  other@y.com ")]).toEqual([
      "me@gmail.com",
      "friend@x.in",
      "other@y.com",
    ]);
  });

  it("refuses everyone when the list is empty", () => {
    expect(isEmailAllowed("me@gmail.com", "")).toBe(false);
    expect(isEmailAllowed("me@gmail.com", undefined)).toBe(false);
  });

  it("matches case-insensitively and only exact addresses", () => {
    expect(isEmailAllowed("ME@gmail.com", "me@gmail.com")).toBe(true);
    expect(isEmailAllowed("me@gmail.com.evil.com", "me@gmail.com")).toBe(false);
    expect(isEmailAllowed(null, "me@gmail.com")).toBe(false);
  });
});

describe("configuration", () => {
  it("needs client id, secret and at least one allowed email", () => {
    process.env.GOOGLE_CLIENT_ID = "id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    process.env.ALLOWED_EMAILS = "";
    expect(isGoogleSignInConfigured()).toBe(false);
    process.env.ALLOWED_EMAILS = "me@gmail.com";
    expect(isGoogleSignInConfigured()).toBe(true);
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(isGoogleSignInConfigured()).toBe(false);
  });

  it("allows Google sign-in in open mode even when ALLOWED_EMAILS is empty", () => {
    process.env.GOOGLE_CLIENT_ID = "id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    process.env.ALLOWED_EMAILS = "";
    delete process.env.SIGNUP_MODE;
    expect(isGoogleSignInConfigured()).toBe(false);
    process.env.SIGNUP_MODE = "open";
    expect(isGoogleSignInConfigured()).toBe(true);
  });

  it("prefers APP_URL over the request origin for redirects", () => {
    delete process.env.APP_URL;
    expect(signInRedirectUri("http://localhost:3000")).toBe(
      "http://localhost:3000/api/auth/google/callback",
    );
    process.env.APP_URL = "https://lifevels.example.com/";
    expect(resolveAppUrl("http://10.0.0.5:3000")).toBe("https://lifevels.example.com");
    expect(signInRedirectUri("http://10.0.0.5:3000")).toBe(
      "https://lifevels.example.com/api/auth/google/callback",
    );
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths and rejects anything else", () => {
    expect(safeNextPath("/finance/accounts?x=1")).toBe("/finance/accounts?x=1");
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(safeNextPath("/login")).toBe("/dashboard");
    expect(safeNextPath("/api/auth/google")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});

describe("safeAdminNextPath", () => {
  it("keeps same-site admin paths only", () => {
    expect(safeAdminNextPath("/admin")).toBe("/admin");
    expect(safeAdminNextPath("/admin/users/u-1?tab=audit")).toBe(
      "/admin/users/u-1?tab=audit",
    );
    expect(safeAdminNextPath("/admin/system#demo-data")).toBe("/admin/system#demo-data");
    expect(safeAdminNextPath("/dashboard")).toBe("/admin");
    expect(safeAdminNextPath("/login")).toBe("/admin");
    expect(safeAdminNextPath("/admin/../login")).toBe("/admin");
    expect(safeAdminNextPath("/admin/%2e%2e/login")).toBe("/admin");
    expect(safeAdminNextPath("/admin/%252e%252e/login")).toBe("/admin");
    expect(safeAdminNextPath("/admin/..%2flogin")).toBe("/admin");
    expect(safeAdminNextPath("/admin/..%5clogin")).toBe("/admin");
    expect(safeAdminNextPath("/admin/%2e%2e%5c/login")).toBe("/admin");
    expect(safeAdminNextPath("https://evil.com/admin")).toBe("/admin");
    expect(safeAdminNextPath("//evil.com/admin")).toBe("/admin");
    expect(safeAdminNextPath("/\\evil.com/admin")).toBe("/admin");
    expect(safeAdminNextPath("/administrator")).toBe("/admin");
    expect(safeAdminNextPath(null)).toBe("/admin");
  });
});

describe("signInErrorMessage", () => {
  it("explains a mismatched Google re-auth attempt", () => {
    expect(signInErrorMessage("reauth_mismatch")).toMatch(/doesn't match the owner/);
  });

  it("maps known codes and falls back for unknown ones", () => {
    expect(signInErrorMessage("not_allowed")).toMatch(/doesn't have access/);
    expect(signInErrorMessage("session_expired")).toBe("Your session ended. Sign in again.");
    expect(signInErrorMessage("deletion_due")).toBe(
      "This account is scheduled for deletion and can no longer be recovered.",
    );
    expect(signInErrorMessage("whatever")).toMatch(/didn't work/);
    expect(signInErrorMessage(null)).toBeNull();
  });
});
