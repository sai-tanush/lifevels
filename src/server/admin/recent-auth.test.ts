import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type MockCookieStore = {
  values: Map<string, string>;
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
};

const mockCookies = vi.hoisted(() => {
  const values = new Map<string, string>();
  const store: MockCookieStore = {
    values,
    get: vi.fn((name: string) =>
      values.has(name) ? { name, value: values.get(name) as string } : undefined,
    ),
    set: vi.fn((cookie: { name: string; value: string }) => {
      values.set(cookie.name, cookie.value);
    }),
    delete: vi.fn((name: string) => {
      values.delete(name);
    }),
  };
  return store;
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookies),
  headers: vi.fn(async () => new Headers()),
}));

type RecentAuthModule = typeof import("./recent-auth");

let recentAuth: RecentAuthModule;

const SECRET = "recent-auth-test-secret-0123456789abcdef";
const T0 = Date.parse("2026-12-20T10:00:00Z");

beforeAll(async () => {
  process.env.SESSION_SECRET = SECRET;
  recentAuth = await import("./recent-auth");
});

beforeEach(() => {
  process.env.SESSION_SECRET = SECRET;
  mockCookies.values.clear();
  mockCookies.get.mockClear();
  mockCookies.set.mockClear();
  mockCookies.delete.mockClear();
});

afterAll(() => {
  delete process.env.SESSION_SECRET;
});

describe("recent-auth token", () => {
  it("accepts a matching token for 10 minutes", async () => {
    const token = await recentAuth.signRecentAuthToken("owner-1", T0);
    expect(token).toBeTruthy();
    expect(await recentAuth.verifyRecentAuthToken(token, "owner-1", T0)).toBe(true);
    expect(
      await recentAuth.verifyRecentAuthToken(
        token,
        "owner-1",
        T0 + recentAuth.ADMIN_REAUTH_TTL_MS - 1000,
      ),
    ).toBe(true);
    expect(
      await recentAuth.verifyRecentAuthToken(
        token,
        "owner-1",
        T0 + recentAuth.ADMIN_REAUTH_TTL_MS + 1000,
      ),
    ).toBe(false);
  });

  it("rejects wrong users, tampered tokens and missing secrets", async () => {
    const token = await recentAuth.signRecentAuthToken("owner-1", T0);
    expect(await recentAuth.verifyRecentAuthToken(token, "owner-2", T0)).toBe(false);
    expect(await recentAuth.verifyRecentAuthToken(`${token}x`, "owner-1", T0)).toBe(false);
    expect(await recentAuth.verifyRecentAuthToken(null, "owner-1", T0)).toBe(false);
    delete process.env.SESSION_SECRET;
    expect(await recentAuth.signRecentAuthToken("owner-1", T0)).toBeNull();
    expect(await recentAuth.verifyRecentAuthToken(token, "owner-1", T0)).toBe(false);
  });
});

describe("recent-auth cookie", () => {
  it("requires a valid signed cookie for the same user", async () => {
    const token = await recentAuth.signRecentAuthToken("owner-1", T0);
    mockCookies.values.set(recentAuth.ADMIN_REAUTH_COOKIE, token as string);

    expect(await recentAuth.requireRecentAuth("owner-1", T0)).toBe(true);
    expect(await recentAuth.requireRecentAuth("owner-2", T0)).toBe(false);
    expect(
      await recentAuth.requireRecentAuth("owner-1", T0 + recentAuth.ADMIN_REAUTH_TTL_MS + 1000),
    ).toBe(false);
    mockCookies.values.clear();
    expect(await recentAuth.requireRecentAuth("owner-1", T0)).toBe(false);
  });

  it("sets and clears the signed httpOnly cookie", async () => {
    await recentAuth.setRecentAuthCookie("owner-1", T0);
    expect(mockCookies.set).toHaveBeenCalledTimes(1);
    expect(mockCookies.set).toHaveBeenCalledWith(
      expect.objectContaining({
        name: recentAuth.ADMIN_REAUTH_COOKIE,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      }),
    );
    const stored = mockCookies.values.get(recentAuth.ADMIN_REAUTH_COOKIE);
    expect(await recentAuth.verifyRecentAuthToken(stored, "owner-1", T0)).toBe(true);

    await recentAuth.clearRecentAuthCookie();
    expect(mockCookies.delete).toHaveBeenCalledWith(recentAuth.ADMIN_REAUTH_COOKIE);
    expect(mockCookies.values.has(recentAuth.ADMIN_REAUTH_COOKIE)).toBe(false);
  });
});
