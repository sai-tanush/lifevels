import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

async function cspHeader(): Promise<string> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const catchAll = rules.find((rule) => rule.source === "/(.*)");
  const header = catchAll?.headers.find((item) => item.key === "Content-Security-Policy");
  return header?.value ?? "";
}

describe("voice CSP", () => {
  it("allows wasm and Hugging Face subdomains without jsdelivr or a bare wildcard", async () => {
    const csp = await cspHeader();
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("https://huggingface.co");
    expect(csp).toContain("https://*.huggingface.co");
    expect(csp).toContain("https://*.hf.co");
    expect(csp).not.toContain("jsdelivr");
    expect(csp).not.toMatch(/(^|\s)\*(\s|;|$)/);
  });

  it("does not put a custom mirror host into script-src and adds its origin to connect-src", async () => {
    const previous = process.env.NEXT_PUBLIC_STT_MODEL_HOST;
    process.env.NEXT_PUBLIC_STT_MODEL_HOST = "https://mirror.example.com/models/";
    try {
      const csp = await cspHeader();
      expect(csp).toContain("connect-src 'self' blob:");
      expect(csp).toContain("https://mirror.example.com");
      const scriptSrc = csp.split("; ").find((part) => part.startsWith("script-src ")) ?? "";
      expect(scriptSrc).not.toContain("mirror.example.com");
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_STT_MODEL_HOST;
      else process.env.NEXT_PUBLIC_STT_MODEL_HOST = previous;
    }
  });
});
