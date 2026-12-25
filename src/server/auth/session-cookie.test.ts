import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const headerState = vi.hoisted(() => ({ proto: null as string | null }));
const cookieSet = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => {
    const values = new Headers();
    if (headerState.proto) values.set("x-forwarded-proto", headerState.proto);
    return values;
  }),
  cookies: vi.fn(async () => ({
    set: cookieSet,
    delete: vi.fn(),
  })),
}));

const { isSecureCookieRequest, setSessionCookie } = await import("./session-cookie");

const originalAppUrl = process.env.APP_URL;
const originalCookieSecure = process.env.COOKIE_SECURE;
const originalSessionSecret = process.env.SESSION_SECRET;

beforeAll(() => {
  process.env.SESSION_SECRET = "session-cookie-test-secret-0123456789abcdef";
});

afterAll(() => {
  if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSessionSecret;
});

beforeEach(() => {
  delete process.env.APP_URL;
  delete process.env.COOKIE_SECURE;
  headerState.proto = null;
  cookieSet.mockClear();
});

afterEach(() => {
  if (originalAppUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalAppUrl;
  if (originalCookieSecure === undefined) delete process.env.COOKIE_SECURE;
  else process.env.COOKIE_SECURE = originalCookieSecure;
});

describe("isSecureCookieRequest", () => {
  it("is false over plain http locally", async () => {
    expect(await isSecureCookieRequest()).toBe(false);
    headerState.proto = "http";
    expect(await isSecureCookieRequest()).toBe(false);
  });

  it("is true when x-forwarded-proto is https, APP_URL is https or COOKIE_SECURE is true", async () => {
    headerState.proto = "https";
    expect(await isSecureCookieRequest()).toBe(true);

    headerState.proto = "http";
    process.env.APP_URL = "https://lifevels.example.com";
    expect(await isSecureCookieRequest()).toBe(true);

    delete process.env.APP_URL;
    process.env.COOKIE_SECURE = "true";
    expect(await isSecureCookieRequest()).toBe(true);
  });
});

describe("setSessionCookie", () => {
  it("marks planner_session Secure over https headers and with an https APP_URL", async () => {
    headerState.proto = "https";
    await setSessionCookie({ userId: "u1", email: "u1@example.com" });
    expect(cookieSet).toHaveBeenLastCalledWith(
      "planner_session",
      expect.any(String),
      expect.objectContaining({ httpOnly: true, secure: true, path: "/" }),
    );

    headerState.proto = "http";
    process.env.APP_URL = "https://lifevels.example.com";
    await setSessionCookie({ userId: "u1", email: "u1@example.com" });
    expect(cookieSet).toHaveBeenLastCalledWith(
      "planner_session",
      expect.any(String),
      expect.objectContaining({ secure: true }),
    );
  });

  it("leaves Secure false over plain local http", async () => {
    await setSessionCookie({ userId: "u1", email: "u1@example.com" });
    expect(cookieSet).toHaveBeenLastCalledWith(
      "planner_session",
      expect.any(String),
      expect.objectContaining({ secure: false }),
    );
  });
});
