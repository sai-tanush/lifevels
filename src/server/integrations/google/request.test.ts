import { afterEach, describe, expect, it } from "vitest";
import { isSecureRequest } from "./request";

const original = process.env.APP_URL;

afterEach(() => {
  if (original === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = original;
});

describe("isSecureRequest", () => {
  it("treats x-forwarded-proto https and direct https requests as secure", () => {
    delete process.env.APP_URL;
    const forwarded = new Request("http://127.0.0.1/api", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(isSecureRequest(forwarded)).toBe(true);
    expect(isSecureRequest(new Request("https://lifevels.example.com/api"))).toBe(true);
  });

  it("is false over plain http without secure proxy headers", () => {
    delete process.env.APP_URL;
    expect(isSecureRequest(new Request("http://127.0.0.1/api"))).toBe(false);
    expect(
      isSecureRequest(
        new Request("http://127.0.0.1/api", { headers: { "x-forwarded-proto": "http" } }),
      ),
    ).toBe(false);
  });

  it("honours an https APP_URL even when the internal request is http", () => {
    process.env.APP_URL = "https://lifevels.example.com";
    expect(isSecureRequest(new Request("http://127.0.0.1/api"))).toBe(true);

    process.env.APP_URL = "http://localhost:4120";
    expect(isSecureRequest(new Request("http://127.0.0.1/api"))).toBe(false);
  });
});
