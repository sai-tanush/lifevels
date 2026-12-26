import { afterEach, describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

const savedEnv = { APP_ENV: process.env.APP_ENV, APP_URL: process.env.APP_URL };

function restoreEnv(): void {
  if (savedEnv.APP_ENV === undefined) delete process.env.APP_ENV;
  else process.env.APP_ENV = savedEnv.APP_ENV;
  if (savedEnv.APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = savedEnv.APP_URL;
}

afterEach(restoreEnv);

describe("robots.ts", () => {
  it("disallows everything outside production", () => {
    delete process.env.APP_ENV;
    delete process.env.APP_URL;
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it("disallows everything on a non-public host even with APP_ENV=production", () => {
    process.env.APP_ENV = "production";
    process.env.APP_URL = "https://staging.lifevels.cloud";
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it("allows the marketing pages and points at the sitemap in production", () => {
    process.env.APP_ENV = "production";
    process.env.APP_URL = "https://lifevels.cloud";
    const result = robots();
    expect(result.rules).toMatchObject({ userAgent: "*", allow: "/" });
    expect(result.sitemap).toBe("https://lifevels.cloud/sitemap.xml");
  });
});

describe("sitemap.ts", () => {
  it("leaks no URLs outside production", () => {
    delete process.env.APP_ENV;
    process.env.APP_URL = "https://lifevels.cloud";
    expect(sitemap()).toEqual([]);
  });

  it("leaks no URLs on a non-public host", () => {
    process.env.APP_ENV = "production";
    process.env.APP_URL = "https://staging.lifevels.cloud";
    expect(sitemap()).toEqual([]);
  });

  it("lists the landing, privacy and terms paths in production", () => {
    process.env.APP_ENV = "production";
    process.env.APP_URL = "https://lifevels.cloud/";
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toEqual([
      "https://lifevels.cloud/",
      "https://lifevels.cloud/privacy",
      "https://lifevels.cloud/terms",
    ]);
  });
});
