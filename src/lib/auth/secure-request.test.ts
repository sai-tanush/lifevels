import { afterEach, describe, expect, it } from "vitest";
import { isHttpsAppUrl } from "./secure-request";

const original = process.env.APP_URL;

afterEach(() => {
  if (original === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = original;
});

describe("isHttpsAppUrl", () => {
  it("recognises https APP_URL values and ignores http or empty", () => {
    expect(isHttpsAppUrl("https://lifevels.example.com")).toBe(true);
    expect(isHttpsAppUrl("  HTTPS://Lifevels.example.com/ ")).toBe(true);
    expect(isHttpsAppUrl("http://localhost:4120")).toBe(false);
    expect(isHttpsAppUrl("")).toBe(false);
    expect(isHttpsAppUrl(undefined)).toBe(false);
  });

  it("defaults to the APP_URL environment variable", () => {
    process.env.APP_URL = "https://lifevels.example.com";
    expect(isHttpsAppUrl()).toBe(true);
    process.env.APP_URL = "http://localhost:4120";
    expect(isHttpsAppUrl()).toBe(false);
  });
});
