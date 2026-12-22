import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertAgentBaseUrl,
  fetchWithLimits,
  isLinkLocalAddress,
  isPrivateAddress,
  ProviderNetworkError,
  SsrfError,
} from "./ssrf";

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const privateLookup = async () => [{ address: "10.0.0.5", family: 4 }];
const metadataLookup = async () => [{ address: "169.254.169.254", family: 4 }];

describe("SSRF base URL guard", () => {
  it("allows public https URLs", async () => {
    await expect(
      assertAgentBaseUrl("https://api.openai.com/v1", { lookup: publicLookup, allowPrivate: false }),
    ).resolves.toBe("https://api.openai.com/v1");
  });

  it("rejects http, odd schemes and credentials", async () => {
    await expect(
      assertAgentBaseUrl("http://api.openai.com/v1", { lookup: publicLookup, allowPrivate: false }),
    ).rejects.toThrow(SsrfError);
    await expect(
      assertAgentBaseUrl("ftp://api.openai.com/v1", { lookup: publicLookup, allowPrivate: false }),
    ).rejects.toThrow(SsrfError);
    await expect(
      assertAgentBaseUrl("https://user:pass@api.openai.com/v1", { lookup: publicLookup }),
    ).rejects.toThrow(SsrfError);
  });

  it("allows localhost http only with the private flag", async () => {
    await expect(
      assertAgentBaseUrl("http://localhost:11434/v1", { allowPrivate: false }),
    ).rejects.toThrow(/https/);
    await expect(
      assertAgentBaseUrl("http://localhost:11434/v1", { allowPrivate: true }),
    ).resolves.toBe("http://localhost:11434/v1");
    await expect(
      assertAgentBaseUrl("http://127.0.0.1:11434/v1", { allowPrivate: true }),
    ).resolves.toBe("http://127.0.0.1:11434/v1");
  });

  it("blocks private ranges by default and allows them with the flag", async () => {
    await expect(
      assertAgentBaseUrl("https://private.example/v1", { lookup: privateLookup, allowPrivate: false }),
    ).rejects.toThrow(/private/);
    await expect(
      assertAgentBaseUrl("https://private.example/v1", { lookup: privateLookup, allowPrivate: true }),
    ).resolves.toBe("https://private.example/v1");
    await expect(
      assertAgentBaseUrl("https://10.1.2.3/v1", { allowPrivate: false }),
    ).rejects.toThrow(/private/);
    await expect(
      assertAgentBaseUrl("https://192.168.1.4/v1", { allowPrivate: false }),
    ).rejects.toThrow(/private/);
  });

  it("always blocks link-local and metadata addresses", async () => {
    for (const allowPrivate of [false, true]) {
      await expect(
        assertAgentBaseUrl("https://169.254.169.254/latest", { allowPrivate }),
      ).rejects.toThrow(/link-local|metadata/);
      await expect(
        assertAgentBaseUrl("http://169.254.169.254/latest", { allowPrivate }),
      ).rejects.toThrow(/link-local|metadata/);
      await expect(
        assertAgentBaseUrl("https://metadata.example/v1", {
          lookup: metadataLookup,
          allowPrivate,
        }),
      ).rejects.toThrow(/link-local|metadata/);
      await expect(
        assertAgentBaseUrl("https://[fe80::1]/v1", { allowPrivate }),
      ).rejects.toThrow(/link-local|metadata/);
      await expect(
        assertAgentBaseUrl("https://[::ffff:169.254.169.254]/v1", { allowPrivate }),
      ).rejects.toThrow(/link-local|metadata/);
    }
    expect(isLinkLocalAddress("169.254.1.2")).toBe(true);
    expect(isLinkLocalAddress("93.184.216.34")).toBe(false);
    expect(isPrivateAddress("172.16.4.2")).toBe(true);
    expect(isPrivateAddress("::1")).toBe(true);
  });

  it("does not read the env flag by default in production", async () => {
    const original = process.env.AGENT_ALLOW_PRIVATE_BASE_URL;
    process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "0";
    try {
      await expect(assertAgentBaseUrl("http://localhost:1234/v1")).rejects.toThrow(SsrfError);
    } finally {
      if (original === undefined) delete process.env.AGENT_ALLOW_PRIVATE_BASE_URL;
      else process.env.AGENT_ALLOW_PRIVATE_BASE_URL = original;
    }
  });
});

function startServer(handler: http.RequestListener): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length > 0) {
    const close = closers.pop();
    if (close) await close();
  }
});

describe("guarded fetch limits", () => {
  it("rejects redirects instead of following them", async () => {
    const server = await startServer((_req, res) => {
      res.writeHead(302, { Location: "/elsewhere" });
      res.end();
    });
    closers.push(server.close);
    await expect(
      fetchWithLimits(`${server.url}/v1/chat/completions`, { method: "GET" }, { guard: true, allowPrivate: true }),
    ).rejects.toThrow(/redirected/);
  });

  it("blocks a guard-flagged request when private access is off", async () => {
    const server = await startServer((_req, res) => {
      res.writeHead(200);
      res.end("{}");
    });
    closers.push(server.close);
    await expect(
      fetchWithLimits(`${server.url}/v1`, { method: "GET" }, { guard: true, allowPrivate: false }),
    ).rejects.toThrow(SsrfError);
  });

  it("caps response size and times out slow servers", async () => {
    const big = await startServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("x".repeat(200));
    });
    closers.push(big.close);
    await expect(
      fetchWithLimits(`${big.url}/v1`, { method: "GET" }, { guard: false, maxBytes: 50 }),
    ).rejects.toThrow(ProviderNetworkError);

    const slow = await startServer((_req, res) => {
      setTimeout(() => {
        res.writeHead(200);
        res.end("late");
      }, 400);
    });
    closers.push(slow.close);
    await expect(
      fetchWithLimits(`${slow.url}/v1`, { method: "GET" }, { guard: false, timeoutMs: 40 }),
    ).rejects.toThrow(/timed out|reach|too long/i);
  });
});
