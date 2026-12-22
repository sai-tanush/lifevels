import dns from "node:dns/promises";
import net from "node:net";

/**
 * SSRF guard for user-supplied provider base URLs (openai_compatible).
 * HTTPS only; http/private targets only with AGENT_ALLOW_PRIVATE_BASE_URL=1;
 * link-local/metadata addresses are always blocked, redirects are never
 * followed, responses are capped and requests time out.
 */

export const PROVIDER_TIMEOUT_MS = 30_000;
export const PROVIDER_MAX_RESPONSE_BYTES = 1024 * 1024;

export class SsrfError extends Error {
  constructor(message = "That base URL isn't allowed.") {
    super(message);
    this.name = "SsrfError";
  }
}

export type LookupAddress = { address: string; family: number };
export type LookupFn = (hostname: string) => Promise<LookupAddress[]>;

const defaultLookup: LookupFn = async (hostname) => {
  const rows = await dns.lookup(hostname, { all: true, verbatim: true });
  return rows.map((row) => ({ address: row.address, family: row.family }));
};

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function inV4(value: number, base: string, bits: number): boolean {
  const baseValue = ipv4ToInt(base);
  if (baseValue === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (baseValue & mask);
}

function stripMappedV6(ip: string): string | null {
  const lower = ip.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const rest = lower.slice(7);
    if (rest.includes(".")) return rest;
    const hex = rest.split(":");
    if (hex.length === 2 && hex.every((part) => /^[0-9a-f]{1,4}$/.test(part))) {
      const high = parseInt(hex[0], 16);
      const low = parseInt(hex[1], 16);
      return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
    }
  }
  return null;
}

function v6ToBytes(ip: string): number[] | null {
  const lower = ip.toLowerCase();
  if (!lower.includes(":")) return null;
  const halves = lower.split("::");
  if (halves.length > 2) return null;
  const expand = (part: string): string[] => (part ? part.split(":") : []);
  const head = expand(halves[0] ?? "");
  const tail = halves.length === 2 ? expand(halves[1] ?? "") : [];
  const missing = 8 - (head.length + tail.length);
  if (halves.length === 1 && head.length !== 8) return null;
  if (missing < 0) return null;
  const groups = [...head, ...Array.from({ length: missing }, () => "0"), ...tail];
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    const value = parseInt(group, 16);
    bytes.push(value >> 8, value & 255);
  }
  return bytes;
}

export function isLinkLocalAddress(ip: string): boolean {
  const mapped = stripMappedV6(ip);
  const address = mapped ?? ip;
  if (net.isIPv4(address)) {
    const value = ipv4ToInt(address);
    return value !== null && inV4(value, "169.254.0.0", 16);
  }
  const bytes = v6ToBytes(address);
  if (!bytes) return false;
  // fe80::/10
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return true;
  return false;
}

export function isPrivateAddress(ip: string): boolean {
  const mapped = stripMappedV6(ip);
  const address = mapped ?? ip;
  if (net.isIPv4(address)) {
    const value = ipv4ToInt(address);
    if (value === null) return false;
    return (
      inV4(value, "0.0.0.0", 8) ||
      inV4(value, "10.0.0.0", 8) ||
      inV4(value, "100.64.0.0", 10) ||
      inV4(value, "127.0.0.0", 8) ||
      inV4(value, "169.254.0.0", 16) ||
      inV4(value, "172.16.0.0", 12) ||
      inV4(value, "192.0.0.0", 24) ||
      inV4(value, "192.168.0.0", 16) ||
      inV4(value, "198.18.0.0", 15) ||
      inV4(value, "224.0.0.0", 4) ||
      inV4(value, "240.0.0.0", 4)
    );
  }
  const bytes = v6ToBytes(address);
  if (!bytes) return false;
  const allZeroFirst7 = bytes.slice(0, 7).every((byte) => byte === 0);
  if (allZeroFirst7 && (bytes[7] === 0 || bytes[7] === 1)) return true; // :: / ::1
  if ((bytes[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  return false;
}

export function isLoopbackAddress(ip: string): boolean {
  const mapped = stripMappedV6(ip);
  const address = mapped ?? ip;
  if (net.isIPv4(address)) {
    const value = ipv4ToInt(address);
    return value !== null && inV4(value, "127.0.0.0", 8);
  }
  const bytes = v6ToBytes(address);
  if (!bytes) return false;
  return bytes.slice(0, 7).every((byte) => byte === 0) && bytes[7] === 1;
}

function isLocalhostName(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "localhost" || host.endsWith(".localhost");
}

export function allowPrivateBaseUrls(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AGENT_ALLOW_PRIVATE_BASE_URL?.trim() === "1";
}

export type AssertBaseUrlOptions = {
  allowPrivate?: boolean;
  lookup?: LookupFn;
  env?: NodeJS.ProcessEnv;
};

/**
 * Validates a base URL and returns its normalized form (no trailing slash).
 * Resolves the hostname and checks every resolved address.
 */
export async function assertAgentBaseUrl(
  raw: string,
  options: AssertBaseUrlOptions = {},
): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SsrfError("Enter a valid base URL, like https://api.openai.com/v1.");
  }
  if (url.username || url.password) {
    throw new SsrfError("Don't put credentials in the base URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new SsrfError("The base URL must use https.");
  }
  const allowPrivate = options.allowPrivate ?? allowPrivateBaseUrls(options.env);
  const hostname = url.hostname;
  if (!hostname) throw new SsrfError("Enter a valid base URL.");

  const bareHost =
    hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  const hostIsLocalhost = isLocalhostName(bareHost);
  const literal = net.isIP(bareHost) !== 0;
  const lookup = options.lookup ?? defaultLookup;
  let addresses: string[];
  if (literal) {
    addresses = [bareHost];
  } else if (hostIsLocalhost) {
    addresses = ["127.0.0.1"];
  } else {
    try {
      const rows = await lookup(bareHost);
      addresses = rows.map((row) => row.address);
    } catch {
      throw new SsrfError("Couldn't look up that base URL's host.");
    }
  }
  if (addresses.length === 0) {
    throw new SsrfError("Couldn't look up that base URL's host.");
  }

  for (const address of addresses) {
    if (isLinkLocalAddress(address)) {
      throw new SsrfError("That base URL points to a link-local or metadata address.");
    }
  }

  const anyPrivate = addresses.some((address) => isPrivateAddress(address));
  if (url.protocol === "http:") {
    if (!allowPrivate) {
      throw new SsrfError("The base URL must use https. Only localhost works without it on.");
    }
    const allLocal = addresses.every(
      (address) => isPrivateAddress(address) || isLoopbackAddress(address),
    );
    if (!allLocal) {
      throw new SsrfError("http base URLs only work for localhost or private hosts.");
    }
  } else if (anyPrivate && !allowPrivate) {
    throw new SsrfError("That base URL points to a private address.");
  }

  const normalized = url.toString();
  return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
}

export function combineAbortSignals(
  timeoutMs: number,
  caller?: AbortSignal | null,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error("Request timed out."));
  }, timeoutMs);
  const onAbort = () => controller.abort(caller?.reason ?? new Error("Aborted."));
  if (caller) {
    if (caller.aborted) onAbort();
    else caller.addEventListener("abort", onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      caller?.removeEventListener("abort", onAbort);
    },
  };
}

export type FetchLimitsOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal | null;
  /** Re-validate the URL through the SSRF guard before fetching (openai_compatible). */
  guard?: boolean;
  allowPrivate?: boolean;
  lookup?: LookupFn;
};

export class ProviderNetworkError extends Error {
  constructor(message = "Couldn't reach the provider.") {
    super(message);
    this.name = "ProviderNetworkError";
  }
}

export async function fetchWithLimits(
  rawUrl: string,
  init: RequestInit,
  options: FetchLimitsOptions = {},
): Promise<{ status: number; ok: boolean; headers: Headers; text: string }> {
  if (options.guard) {
    await assertAgentBaseUrl(rawUrl, {
      allowPrivate: options.allowPrivate,
      lookup: options.lookup,
    });
  }
  const { signal, cleanup } = combineAbortSignals(
    options.timeoutMs ?? PROVIDER_TIMEOUT_MS,
    options.signal,
  );
  try {
    let response: Response;
    try {
      response = await fetch(rawUrl, { ...init, signal, redirect: "manual" });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new ProviderNetworkError(
        error instanceof Error && /timed out/i.test(error.message)
          ? "The provider took too long to answer."
          : "Couldn't reach the provider.",
      );
    }
    if (response.status >= 300 && response.status < 400) {
      throw new SsrfError("The provider redirected the request, which isn't allowed.");
    }
    const maxBytes = options.maxBytes ?? PROVIDER_MAX_RESPONSE_BYTES;
    const declared = Number(response.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ProviderNetworkError("The provider's response was too large.");
    }
    const reader = response.body?.getReader();
    let text = "";
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new ProviderNetworkError("The provider's response was too large.");
        }
        chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      text = new TextDecoder().decode(merged);
    } else {
      text = await response.text();
      if (text.length > maxBytes) {
        throw new ProviderNetworkError("The provider's response was too large.");
      }
    }
    return { status: response.status, ok: response.ok, headers: response.headers, text };
  } finally {
    cleanup();
  }
}
