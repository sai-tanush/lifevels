import { describe, expect, it } from "vitest";
import { reauthGoogleHref, resolveReauthOptions } from "./re-auth-options";

describe("reauth dialog options", () => {
  it("shows only Google when there is no stored or configured owner password", () => {
    expect(
      resolveReauthOptions({
        hasPassword: false,
        ownerPasswordConfigured: false,
        googleSignInConfigured: true,
      }),
    ).toEqual({
      passwordAvailable: false,
      ownerPasswordHint: false,
      googleAvailable: true,
    });
  });

  it("keeps the password field when the configured owner password exists and shows both", () => {
    expect(
      resolveReauthOptions({
        hasPassword: false,
        ownerPasswordConfigured: true,
        googleSignInConfigured: true,
      }),
    ).toEqual({
      passwordAvailable: true,
      ownerPasswordHint: true,
      googleAvailable: true,
    });
  });

  it("shows both for a stored password owner when Google is configured", () => {
    expect(
      resolveReauthOptions({
        hasPassword: true,
        ownerPasswordConfigured: false,
        googleSignInConfigured: true,
      }),
    ).toEqual({
      passwordAvailable: true,
      ownerPasswordHint: false,
      googleAvailable: true,
    });
  });

  it("preserves the password-only dialog when Google is not configured", () => {
    expect(
      resolveReauthOptions({
        hasPassword: true,
        ownerPasswordConfigured: false,
        googleSignInConfigured: false,
      }),
    ).toEqual({
      passwordAvailable: true,
      ownerPasswordHint: false,
      googleAvailable: false,
    });
  });
});

describe("reauth Google href", () => {
  it("targets the Google start route with a safe admin next and reauth marker", () => {
    const href = reauthGoogleHref("/admin/users/u-1");
    expect(href).toBe("/api/auth/google?next=%2Fadmin%2Fusers%2Fu-1&reauth=1");
    const url = new URL(href, "http://localhost");
    expect(url.pathname).toBe("/api/auth/google");
    expect(url.searchParams.get("next")).toBe("/admin/users/u-1");
    expect(url.searchParams.get("reauth")).toBe("1");
  });
});
