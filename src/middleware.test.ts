import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session";

const SECRET = "middleware-test-secret-0123456789abcdef0123456789";

function request(path: string, options: { token?: string } = {}): NextRequest {
  const headers = new Headers();
  if (options.token) headers.set("cookie", `${SESSION_COOKIE}=${options.token}`);
  return new NextRequest(new URL(path, "https://lifevels.example.com"), { headers });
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
    "/robots.txt",
    "/sitemap.xml",
    "/opengraph-image",
    "/twitter-image",
  ])("lets a signed-out visitor view %s", async (path) => {
    const response = await middleware(request(path));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("redirects other signed-out paths to /login with the next path", async () => {
    const response = await middleware(request("/tasks?view=upcoming"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://lifevels.example.com/login?next=%2Ftasks%3Fview%3Dupcoming",
    );
  });

  it("sends a signed-in visitor on / to /dashboard", async () => {
    const response = await middleware(request("/", { token }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://lifevels.example.com/dashboard");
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
    expect(response.headers.get("location")).toBe("https://lifevels.example.com/dashboard");
  });

  it("forwards the verified user header for signed-in requests", async () => {
    const response = await middleware(request("/dashboard", { token }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-override-headers")).toContain("x-lifevels-user");
  });
});
