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

  it("refuses mapped, unspecified, obfuscated IPs and userinfo tricks", async () => {
    const cases = [
      "https://[::ffff:127.0.0.1]/v1",
      "https://[::ffff:7f00:1]/v1",
      "https://0.0.0.0/v1",
      "https://169.254.169.254/v1",
      "https://2130706433/v1",
      "https://0177.0.0.1/v1",
      "https://0x7f.0.0.1/v1",
      "https://0x7f000001/v1",
      "https://good.com@127.0.0.1/",
    ];
    for (const raw of cases) {
      await expect(
        assertAgentBaseUrl(raw, { lookup: publicLookup, allowPrivate: false }),
      ).rejects.toThrow(SsrfError);
      await expect(
        assertAgentBaseUrl(raw, { lookup: publicLookup, allowPrivate: true }),
      ).rejects.toThrow(SsrfError);
    }
    expect(isPrivateAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateAddress("0.0.0.0")).toBe(true);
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
  it("pins the validated address and keeps the original host header", async () => {
    const hosts: string[] = [];
    const server = await startServer((req, res) => {
      hosts.push(String(req.headers.host));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    });
    closers.push(server.close);
    const port = new URL(server.url).port;
    let lookups = 0;
    const seen: string[] = [];
    const lookup = async (hostname: string) => {
      lookups += 1;
      seen.push(hostname);
      return lookups === 1
        ? [{ address: "127.0.0.1", family: 4 }]
        : [{ address: "127.0.0.2", family: 4 }];
    };
    const result = await fetchWithLimits(
      `http://pinned.example:${port}/v1/chat/completions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hello: "world" }),
      },
      { guard: true, allowPrivate: true, lookup },
    );
    expect(result.status).toBe(200);
    expect(result.ok).toBe(true);
    expect(result.text).toBe('{"ok":true}');
    expect(lookups).toBe(1);
    expect(seen).toEqual(["pinned.example"]);
    expect(hosts).toEqual([`pinned.example:${port}`]);
  });

  it("never falls back to a second lookup answer or reaches loopback after a public answer", async () => {
    const hits: string[] = [];
    const local = await startServer((req, res) => {
      hits.push(req.url ?? "");
      res.writeHead(200);
      res.end("secret");
    });
    closers.push(local.close);
    const port = new URL(local.url).port;
    let lookups = 0;
    const seen: string[] = [];
    const lookup = async (hostname: string) => {
      lookups += 1;
      seen.push(hostname);
      return lookups === 1
        ? [{ address: "203.0.113.1", family: 4 }]
        : [{ address: "127.0.0.1", family: 4 }];
    };
    await expect(
      fetchWithLimits(
        `https://rebind.example:${port}/v1`,
        { method: "GET" },
        { guard: true, allowPrivate: false, lookup, timeoutMs: 150 },
      ),
    ).rejects.toThrow();
    expect(lookups).toBe(1);
    expect(seen).toEqual(["rebind.example"]);
    expect(hits).toHaveLength(0);
  });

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
