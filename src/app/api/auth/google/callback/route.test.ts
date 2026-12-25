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
    expect(response.headers.get("set-cookie")).toContain(
      `${googleSignIn.GOOGLE_SIGNIN_STATE_COOKIE}=;`,
    );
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

  it("refuses a mismatched state and clears the start cookie", async () => {
    const response = await route.GET(requestWithState(reauthState(), "other-state"));

    expect(response.headers.get("location")).toBe(
      "http://localhost/admin/users?q=x&reauth_error=state_mismatch",
    );
    expect(response.headers.get("set-cookie")).toContain(
      `${googleSignIn.GOOGLE_SIGNIN_STATE_COOKIE}=;`,
    );
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(oauthMocks.getToken).not.toHaveBeenCalled();
    expect(userMocks.upsertUserOnSignIn).not.toHaveBeenCalled();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
  });

  it("refuses a reauth callback without the start cookie", async () => {
    const response = await route.GET(
      new NextRequest(
        "http://localhost/api/auth/google/callback?code=code-1&state=state-1",
        { headers: { host: "localhost", "x-forwarded-proto": "http" } },
      ),
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost/login?error=state_mismatch",
    );
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
  });

  it("refuses an unverified email even when it matches the owner", async () => {
    oauthMocks.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        email: "owner@example.com",
        email_verified: false,
      }),
    });

    const response = await route.GET(requestWithState(reauthState()));

    expect(response.headers.get("location")).toBe(
      "http://localhost/admin/users?q=x&reauth_error=unverified",
    );
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(userMocks.upsertUserOnSignIn).not.toHaveBeenCalled();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
  });

  it("refuses when the owner is disabled before the callback finishes", async () => {
    state.upsertResult = { ok: false, reason: "disabled" };

    const response = await route.GET(requestWithState(reauthState()));

    expect(response.headers.get("location")).toBe(
      "http://localhost/admin/users?q=x&reauth_error=not_allowed",
    );
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(response.cookies.get("planner_session")).toBeUndefined();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
    expect(loginEventMocks.recordLoginEvent).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, reason: "disabled" }),
    );
  });

  it("keeps normal non-owner Google sign-in unchanged", async () => {
    oauthMocks.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        email: "member@example.com",
        email_verified: true,
        name: "Member",
        picture: null,
      }),
    });
    state.upsertResult = {
      ok: true,
      user: {
        id: "member-1",
        email: "member@example.com",
        role: "member",
        sessionVersion: 0,
      },
      created: false,
      reason: null,
    };

    const response = await route.GET(
      requestWithState({ state: "state-1", codeVerifier: "verifier-1", next: "/dashboard" }),
    );

    expect(response.headers.get("location")).toBe("http://localhost/dashboard");
    expect(response.cookies.get("planner_session")?.value).toBeTruthy();
    expect(response.cookies.get(recentAuth.ADMIN_REAUTH_COOKIE)).toBeUndefined();
    expect(guardMocks.getAdminUser).not.toHaveBeenCalled();
    expect(auditMocks.recordAdminAudit).not.toHaveBeenCalled();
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
      "/admin/%252e%252e/login",
      "/admin/..%5clogin",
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
