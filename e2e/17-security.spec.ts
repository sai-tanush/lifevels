import { test, expect } from "@playwright/test";

const API_ROUTES: Array<{ method: string; path: string }> = [
  { method: "GET", path: "/api/backups" },
  { method: "POST", path: "/api/backups" },
  { method: "GET", path: "/api/backups/planner-2026-01-01.db" },
  { method: "GET", path: "/api/export/csv" },
  { method: "GET", path: "/api/export/json" },
  { method: "GET", path: "/api/integrations/google/callback" },
  { method: "GET", path: "/api/integrations/google/connect" },
  { method: "POST", path: "/api/push/subscribe" },
  { method: "DELETE", path: "/api/push/subscribe" },
  { method: "POST", path: "/api/push/test" },
  { method: "GET", path: "/api/admin/anything" },
  { method: "POST", path: "/api/admin/anything" },
];

test.describe("unauthenticated API access", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("every /api route redirects to login or returns 401", async ({ page }) => {
    const failures: string[] = [];
    for (const route of API_ROUTES) {
      const response = await page.request.fetch(route.path, {
        method: route.method,
        maxRedirects: 0,
      });
      const status = response.status();
      const location = response.headers()["location"] ?? "";
      const redirected =
        [301, 302, 303, 307, 308].includes(status) && location.includes("/login");
      if (status !== 401 && !redirected) {
        failures.push(`${route.method} ${route.path} -> ${status} ${location}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("export endpoints require auth and do not leak data", async ({ page }) => {
    for (const path of ["/api/export/json", "/api/export/csv"]) {
      const response = await page.request.fetch(path, { maxRedirects: 0 });
      const status = response.status();
      const location = response.headers()["location"] ?? "";
      expect([301, 302, 303, 307, 308, 401], `${path} status`).toContain(status);
      if (status !== 401) {
        expect(location, `${path} redirect target`).toContain("/login");
      }
      const body = await response.text();
      expect(body, `${path} body`).not.toContain("Planvell");
      expect(body).not.toContain("tables");
    }
  });
});

test.describe("authenticated API robustness", () => {
  test("exports download and push routes validate payloads without crashing", async ({ page }) => {
    const json = await page.request.get("/api/export/json");
    expect(json.status()).toBe(200);
    expect(json.headers()["content-type"]).toContain("application/json");
    const data = (await json.json()) as { app?: string; tables?: Record<string, unknown[]> };
    expect(data.app).toBe("Planvell");
    expect(Object.keys(data.tables ?? {}).length).toBeGreaterThan(0);

    const csv = await page.request.get("/api/export/csv");
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("application/zip");
    expect((await csv.body()).byteLength).toBeGreaterThan(100);

    const badJson = await page.request.post("/api/push/subscribe", {
      headers: { "content-type": "application/json" },
      data: "not-json",
    });
    expect(badJson.status()).toBe(400);
    expect(await badJson.json()).toMatchObject({ ok: false });

    const badPayload = await page.request.post("/api/push/subscribe", {
      data: { endpoint: "not-a-url", keys: { p256dh: "", auth: "" } },
    });
    expect(badPayload.status()).toBe(400);
    expect(await badPayload.json()).toMatchObject({ ok: false });

    const badDelete = await page.request.delete("/api/push/subscribe", {
      headers: { "content-type": "application/json" },
      data: "not-json",
    });
    expect(badDelete.status()).toBe(400);
    expect(await badDelete.json()).toMatchObject({ ok: false });

    const backupList = await page.request.get("/api/backups");
    expect(backupList.status()).toBe(200);
    expect(await backupList.json()).toHaveProperty("backups");
  });
});
