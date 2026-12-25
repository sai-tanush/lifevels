import { describe, expect, it } from "vitest";
import { isProductionSite, siteUrl } from "./site";

describe("site env helpers", () => {
  it("only treats APP_ENV=production as production", () => {
    expect(isProductionSite({ APP_ENV: "production" })).toBe(true);
    expect(isProductionSite({ APP_ENV: " Production " })).toBe(true);
    expect(isProductionSite({ APP_ENV: "staging" })).toBe(false);
    expect(isProductionSite({ APP_ENV: "development" })).toBe(false);
    expect(isProductionSite({})).toBe(false);
  });

  it("uses APP_URL without a trailing slash and falls back to localhost", () => {
    expect(siteUrl({ APP_URL: "https://lifevels.cloud/" })).toBe("https://lifevels.cloud");
    expect(siteUrl({ APP_URL: "https://preview.example.com/base/" })).toBe(
      "https://preview.example.com/base",
    );
    expect(siteUrl({ APP_URL: "not a url" })).toBe("http://localhost:4120");
    expect(siteUrl({ APP_URL: "ftp://example.com" })).toBe("http://localhost:4120");
    expect(siteUrl({})).toBe("http://localhost:4120");
  });
});
