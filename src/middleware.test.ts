import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session";

const SECRET = "middleware-test-secret-0123456789abcdef0123456789";
const BASE = "https://lifevels.example.com";

function request(
  path: string,
  options: { token?: string; headers?: Record<string, string> } = {},
): NextRequest {
  const headers = new Headers(options.headers);
  if (options.token) headers.set("cookie", `${SESSION_COOKIE}=${options.token}`);
  return new NextRequest(new URL(path, BASE), { headers });
}

function loginUrl(nextPath: string): string {
  const url = new URL("/login", BASE);
  if (nextPath !== "/") url.searchParams.set("next", nextPath);
  return url.toString();
}

describe("middleware public marketing routes", () => {
  let previousSecret: string | undefined;
  let token: string;

  beforeEach(async () => {
    previousSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = SECRET;
    token = await createSessionToken({ userId: "user-1", email: "person@example.com" });
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it.each([
    "/",
    "/privacy",
    "/terms",
    "/privacy/",
    "/terms/",
    "/robots.txt",
    "/sitemap.xml",
    "/opengraph-image",
    "/twitter-image",
    "/hairline/kernel.js",
    "/hairline/level-stair.js",
  ])("lets a signed-out visitor view %s", async (path) => {
    const response = await middleware(request(path));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it.each([
    "/privacy-anything",
    "/privacy/extra",
    "/terms-extra",
    "/terms/extra",
    "/opengraph-image/extra",
    "/robots.txt.extra",
    "/hairline/other.js",
  ])("redirects %s to /login instead of opening it by prefix", async (path) => {
    const response = await middleware(request(path));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(loginUrl(path));
  });

  it("normalises dot segments before checking the public set", async () => {
    const response = await middleware(request("/terms/../dashboard"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(loginUrl("/dashboard"));
  });

  it("redirects other signed-out paths to /login with the next path", async () => {
    const response = await middleware(request("/tasks?view=upcoming"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(loginUrl("/tasks?view=upcoming"));
  });

  it("sends a signed-in visitor on / to /dashboard", async () => {
    const response = await middleware(request("/", { token }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE}/dashboard`);
  });

  it("lets a signed-in visitor read the marketing and SEO routes", async () => {
    for (const path of ["/privacy", "/terms", "/robots.txt", "/sitemap.xml"]) {
      const response = await middleware(request(path, { token }));
      expect(response.status, path).toBe(200);
      expect(response.headers.get("location"), path).toBeNull();
    }
  });

  it("still sends a signed-in visitor away from auth pages", async () => {
    const response = await middleware(request("/login", { token }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${BASE}/dashboard`);
  });

  it("strips spoofed auth headers from signed-out public requests", async () => {
    const response = await middleware(
      request("/", {
        headers: {
          "x-lifevels-user": "victim",
          "x-lifevels-sv": "999",
          "x-lifevels-path": "/admin",
        },
      }),
    );
    expect(response.status).toBe(200);
    const overridden = (response.headers.get("x-middleware-override-headers") ?? "").split(",");
    expect(overridden).not.toContain("x-lifevels-user");
    expect(overridden).not.toContain("x-lifevels-sv");
    expect(response.headers.get("x-middleware-request-x-lifevels-user")).toBeNull();
    expect(response.headers.get("x-middleware-request-x-lifevels-sv")).toBeNull();
    expect(response.headers.get("x-middleware-request-x-lifevels-path")).toBe("/");
  });

  it("forwards the verified user header and drops spoofed values for signed-in requests", async () => {
    const response = await middleware(
      request("/dashboard", {
        token,
        headers: {
          "x-lifevels-user": "victim",
          "x-lifevels-sv": "999",
          "x-lifevels-path": "/admin",
        },
      }),
    );
    expect(response.status).toBe(200);
    const overridden = (response.headers.get("x-middleware-override-headers") ?? "").split(",");
    expect(overridden).toContain("x-lifevels-user");
    expect(overridden).toContain("x-lifevels-sv");
    expect(response.headers.get("x-middleware-request-x-lifevels-user")).toBe("user-1");
    expect(response.headers.get("x-middleware-request-x-lifevels-sv")).toBe("0");
    expect(response.headers.get("x-middleware-request-x-lifevels-path")).toBe("/dashboard");
  });

  it("keeps public auth and API routes reachable without a session", async () => {
    for (const path of [
      "/api/auth/google",
      "/api/auth/google/callback",
      "/api/auth/session-expired",
      "/api/errors",
      "/api/integrations/strava/webhook",
      "/api/v1/tools",
      "/api/mcp",
    ]) {
      const response = await middleware(request(path));
      expect(response.status, path).toBe(200);
      expect(response.headers.get("location"), path).toBeNull();
    }
  });

  it("still redirects protected API routes to /login with the next path", async () => {
    const response = await middleware(request("/api/export/json"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(loginUrl("/api/export/json"));
  });

  it("lets signed-in API routes through with the verified user header", async () => {
    const response = await middleware(request("/api/export/json", { token }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-request-x-lifevels-user")).toBe("user-1");
  });
});
