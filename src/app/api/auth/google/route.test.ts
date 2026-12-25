import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const googleState = vi.hoisted(() => ({
  authUrlOptions: [] as Record<string, unknown>[],
}));

vi.mock("googleapis", () => ({
  Auth: { CodeChallengeMethod: { S256: "S256" } },
  google: {
    auth: {
      OAuth2: class {
        async generateCodeVerifierAsync() {
          return { codeVerifier: "verifier-1", codeChallenge: "challenge-1" };
        }
        generateAuthUrl(options: Record<string, unknown>) {
          googleState.authUrlOptions.push(options);
          const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
          url.searchParams.set("state", String(options.state));
          url.searchParams.set("prompt", String(options.prompt));
          return url.toString();
        }
      },
    },
  },
}));

const adminState = vi.hoisted(() => ({
  admin: null as { id: string; role: "owner" } | null,
}));

vi.mock("@/server/admin/guard", () => ({
  getAdminUser: vi.fn(async () => adminState.admin),
}));

type RouteModule = typeof import("./route");
let route: RouteModule;

beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  process.env.SIGNUP_MODE = "open";
  process.env.ALLOWED_EMAILS = "";
  delete process.env.APP_URL;
  route = await import("./route");
});

beforeEach(() => {
  googleState.authUrlOptions = [];
  adminState.admin = { id: "owner-1", role: "owner" };
});

afterAll(() => {
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
});

function request(query: string): Request {
  return new Request(`http://localhost/api/auth/google?${query}`, {
    headers: { host: "localhost", "x-forwarded-proto": "http" },
  });
}

function storedFromCookie(response: Response): Record<string, unknown> {
  const setCookie = response.headers.get("set-cookie") ?? "";
  const match = /g_signin=([^;]+)/.exec(setCookie);
  expect(match, setCookie).not.toBeNull();
  return JSON.parse(decodeURIComponent(match![1])) as Record<string, unknown>;
}

describe("/api/auth/google reauth start", () => {
  it("forces account re-authentication and stores an admin next for the owner", async () => {
    const response = await route.GET(request("next=%2Fadmin%2Fusers%3Fq%3Dx&reauth=1"));
    expect(response.status).toBe(307);
    expect(googleState.authUrlOptions[0]?.prompt).toBe("login");
    expect(storedFromCookie(response)).toMatchObject({
      next: "/admin/users?q=x",
      reauth: true,
    });
  });

  it("sanitizes the reauth next to an admin path", async () => {
    const response = await route.GET(request("next=https%3A%2F%2Fevil.com&reauth=1"));
    expect(storedFromCookie(response)).toMatchObject({ next: "/admin", reauth: true });
  });

  it("does not mark a non-owner request as reauth", async () => {
    adminState.admin = null;
    const response = await route.GET(request("next=%2Fadmin%2Fusers&reauth=1"));
    expect(googleState.authUrlOptions[0]?.prompt).toBe("select_account");
    const stored = storedFromCookie(response);
    expect(stored.next).toBe("/admin/users");
    expect(stored.reauth).toBeUndefined();
  });

  it("keeps normal sign-in on account selection", async () => {
    const response = await route.GET(request("next=%2Fdashboard"));
    expect(googleState.authUrlOptions[0]?.prompt).toBe("select_account");
    const stored = storedFromCookie(response);
    expect(stored.next).toBe("/dashboard");
    expect(stored.reauth).toBeUndefined();
  });
});
