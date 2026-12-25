import { afterEach, describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

describe("robots.ts", () => {
  const saved = {
    APP_ENV: process.env.APP_ENV,
    APP_URL: process.env.APP_URL,
  };

  afterEach(() => {
    if (saved.APP_ENV === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = saved.APP_ENV;
    if (saved.APP_URL === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = saved.APP_URL;
  });

  it("disallows everything outside production", () => {
    delete process.env.APP_ENV;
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
  it("lists the landing, privacy and terms paths", () => {
    const previous = process.env.APP_URL;
    process.env.APP_URL = "https://lifevels.cloud/";
    try {
      const urls = sitemap().map((entry) => entry.url);
      expect(urls).toEqual([
        "https://lifevels.cloud/",
        "https://lifevels.cloud/privacy",
        "https://lifevels.cloud/terms",
      ]);
    } finally {
      if (previous === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = previous;
    }
  });
});
