import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const oauthMocks = vi.hoisted(() => ({
  getToken: vi.fn(),
  verifyIdToken: vi.fn(),
}));

vi.mock("googleapis", () => ({
  google: {
    auth: {
      OAuth2: class {
        getToken = oauthMocks.getToken;
        verifyIdToken = oauthMocks.verifyIdToken;
      },
    },
  },
}));

const state = vi.hoisted(() => ({
  admin: null as {
    id: string;
    email: string;
    name: string | null;
    image: string | null;
    role: "owner" | "member";
    createdAt: Date;
    emailVerifiedAt: Date | null;
  } | null,
  upsertResult: null as
    | {
        ok: true;
        user: {
          id: string;
          email: string;
          role: "owner" | "member";
          sessionVersion: number;
        };
        created: boolean;
        reason: null;
      }
    | { ok: false; reason: "not_allowed" | "disabled" | "max_users" }
    | null,
}));

const guardMocks = vi.hoisted(() => ({
  getAdminUser: vi.fn(async () => state.admin),
}));
const userMocks = vi.hoisted(() => ({
  upsertUserOnSignIn: vi.fn(() => state.upsertResult),
}));
const loginEventMocks = vi.hoisted(() => ({
  recordLoginEvent: vi.fn(() => true),
}));
const auditMocks = vi.hoisted(() => ({
  recordAdminAudit: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  })),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("@/server/admin/guard", () => guardMocks);
vi.mock("@/server/system/users", () => userMocks);
vi.mock("@/server/admin/login-events", () => loginEventMocks);
vi.mock("@/server/admin/audit", () => auditMocks);

type RouteModule = typeof import("./route");
type RecentAuthModule = typeof import("@/server/admin/recent-auth");
type GoogleSignInModule = typeof import("@/lib/auth/google-signin");

let route: RouteModule;
let recentAuth: RecentAuthModule;
let googleSignIn: GoogleSignInModule;

const SECRET = "google-callback-test-secret-0123456789abcdef";
const OWNER = {
  id: "owner-1",
  email: "owner@example.com",
  name: "Owner",
  image: null,
  role: "owner" as const,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  emailVerifiedAt: new Date("2026-01-01T00:00:00Z"),
  sessionVersion: 0,
};

beforeAll(async () => {
  process.env.SESSION_SECRET = SECRET;
  process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  process.env.SIGNUP_MODE = "open";
  process.env.ALLOWED_EMAILS = "";
  delete process.env.APP_URL;
  route = await import("./route");
  recentAuth = await import("@/server/admin/recent-auth");
  googleSignIn = await import("@/lib/auth/google-signin");
});

beforeEach(() => {
  state.admin = OWNER;
  state.upsertResult = {
    ok: true,
    user: OWNER,
    created: false,
    reason: null,
  };
  oauthMocks.getToken.mockReset();
  oauthMocks.getToken.mockResolvedValue({ tokens: { id_token: "id-token" } });
  oauthMocks.verifyIdToken.mockReset();
  oauthMocks.verifyIdToken.mockResolvedValue({
    getPayload: () => ({
      email: "owner@example.com",
      email_verified: true,
      name: "Owner",
      picture: null,
    }),
  });
  guardMocks.getAdminUser.mockClear();
  userMocks.upsertUserOnSignIn.mockClear();
  loginEventMocks.recordLoginEvent.mockClear();
  auditMocks.recordAdminAudit.mockClear();
});

afterAll(() => {
  process.env = { ...process.env };
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
});

function requestWithState(stored: Record<string, unknown>, stateValue = "state-1"): NextRequest {
  const encoded = encodeURIComponent(JSON.stringify(stored));
  return new NextRequest(
    `http://localhost/api/auth/google/callback?code=code-1&state=${stateValue}`,
    {
      headers: {
        host: "localhost",
        "x-forwarded-proto": "http",
        cookie: `${googleSignIn.GOOGLE_SIGNIN_STATE_COOKIE}=${encoded}`,
      },
    },
  );
}

function reauthState(next = "/admin/users?q=x"): Record<string, unknown> {
  return { state: "state-1", codeVerifier: "verifier-1", next, reauth: true };
}

describe("Google callback recent-auth flow", () => {
  it("sets the recent-auth cookie and audits when the same owner returns", async () => {
    const response = await route.GET(requestWithState(reauthState()));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/admin/users?q=x");
    const cookie = response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE);
    expect(cookie?.value).toBeTruthy();
    expect(await recentAuth.verifyRecentAuthToken(cookie?.value, OWNER.id)).toBe(true);
    expect(auditMocks.recordAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: OWNER.id,
        action: "admin.reauth",
        targetType: "user",
        targetId: OWNER.id,
        detail: { method: "google" },
      }),
    );
  });

  it("refuses a different Google account and sets no recent-auth cookie", async () => {
    oauthMocks.verifyIdToken.mockResolvedValue({
      getPayload: () => ({ email: "other@example.com", email_verified: true }),
    });

    const response = await route.GET(requestWithState(reauthState()));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/admin/users?q=x&reauth_error=reauth_mismatch",
    );
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(userMocks.upsertUserOnSignIn).not.toHaveBeenCalled();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
  });

  it("refuses when the returned Google account maps to a different user id", async () => {
    state.upsertResult = {
      ok: true,
      user: { ...OWNER, id: "owner-2" },
      created: false,
      reason: null,
    };

    const response = await route.GET(requestWithState(reauthState()));

    expect(response.headers.get("location")).toBe(
      "http://localhost/admin/users?q=x&reauth_error=reauth_mismatch",
    );
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
  });

  it("refuses open-redirect attempts and non-admin destinations", async () => {
    for (const next of [
      "https://evil.com",
      "//evil.com/admin",
      "/admin/../login",
      "/dashboard",
      "/login",
      "/administrator",
    ]) {
      const response = await route.GET(requestWithState(reauthState(next)));
      expect(response.headers.get("location"), next).toBe("http://localhost/admin");
      expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)?.value).toBeTruthy();
    }
  });

  it("gives a non-owner no recent-auth cookie even when the returned account is the owner", async () => {
    for (const admin of [
      null,
      { ...OWNER, id: "member-1", role: "member" as const },
    ]) {
      state.admin = admin;
      auditMocks.recordAdminAudit.mockClear();
      const response = await route.GET(requestWithState(reauthState()));
      expect(response.headers.get("location")).toBe(
        "http://localhost/admin/users?q=x&reauth_error=reauth_mismatch",
      );
      expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
      expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
    }
  });
});
