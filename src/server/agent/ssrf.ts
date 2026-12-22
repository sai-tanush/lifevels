import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * SSRF guard for user-supplied provider base URLs (openai_compatible).
 * HTTPS only; http/private targets only with AGENT_ALLOW_PRIVATE_BASE_URL=1;
 * link-local/metadata and unspecified addresses are always blocked. Guarded
 * requests resolve once, validate every address, and pin the connection to
 * the validated address through a custom lookup so DNS can't rebind between
 * the check and the request. Redirects are never followed, responses are
 * capped and requests time out.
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

/** IPv4 address carried in an IPv4-mapped / IPv4-compatible IPv6 address. */
function v4FromV6(bytes: number[]): string | null {
  const zeroPrefix = bytes.slice(0, 10).every((byte) => byte === 0);
  if (!zeroPrefix) return null;
  const isMapped = bytes[10] === 0xff && bytes[11] === 0xff;
  const isCompatible = bytes[10] === 0 && bytes[11] === 0;
  if (!isMapped && !isCompatible) return null;
  return `${bytes[12]}.${bytes[13]}.${bytes[14]}.${bytes[15]}`;
}

function asV4(ip: string): string | null {
  if (net.isIPv4(ip)) return ip;
  const lower = ip.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const rest = lower.slice(7);
    if (rest.includes(".") && net.isIPv4(rest)) return rest;
  }
  const bytes = v6ToBytes(ip);
  if (!bytes) return null;
  return v4FromV6(bytes);
}

export function isLinkLocalAddress(ip: string): boolean {
  const v4 = asV4(ip);
  if (v4) {
    const value = ipv4ToInt(v4);
    return value !== null && inV4(value, "169.254.0.0", 16);
  }
  const bytes = v6ToBytes(ip);
  if (!bytes) return false;
  // fe80::/10
  return bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80;
}

function isUnspecifiedAddress(ip: string): boolean {
  const v4 = asV4(ip);
  if (v4) {
    const value = ipv4ToInt(v4);
    return value !== null && inV4(value, "0.0.0.0", 8);
  }
  const bytes = v6ToBytes(ip);
  return Boolean(bytes && bytes.every((byte) => byte === 0));
}

export function isPrivateAddress(ip: string): boolean {
  const v4 = asV4(ip);
  if (v4) {
    const value = ipv4ToInt(v4);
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
  const bytes = v6ToBytes(ip);
  if (!bytes) return false;
  const allZeroFirst7 = bytes.slice(0, 7).every((byte) => byte === 0);
  if (allZeroFirst7 && (bytes[7] === 0 || bytes[7] === 1)) return true; // :: / ::1
  if ((bytes[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  return isLinkLocalAddress(ip);
}

export function isLoopbackAddress(ip: string): boolean {
  const v4 = asV4(ip);
  if (v4) {
    const value = ipv4ToInt(v4);
    return value !== null && inV4(value, "127.0.0.0", 8);
  }
  const bytes = v6ToBytes(ip);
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

function isMappedOrCompatibleAddress(ip: string): boolean {
  const bytes = v6ToBytes(ip);
  if (!bytes) return false;
  const zeroPrefix = bytes.slice(0, 10).every((byte) => byte === 0);
  if (!zeroPrefix) return false;
  const mapped = bytes[10] === 0xff && bytes[11] === 0xff;
  const compatible = bytes[10] === 0 && bytes[11] === 0;
  if (!mapped && !compatible) return false;
  // :: and ::1 are ordinary IPv6 unspecified/loopback addresses.
  const isZeroOrLoopback =
    bytes.slice(0, 15).every((byte) => byte === 0) && (bytes[15] === 0 || bytes[15] === 1);
  return !isZeroOrLoopback;
}

function validateResolvedAddress(
  address: string,
  protocol: string,
  allowPrivate: boolean,
): void {
  if (isLinkLocalAddress(address)) {
    throw new SsrfError("That base URL points to a link-local or metadata address.");
  }
  if (isUnspecifiedAddress(address)) {
    throw new SsrfError("That base URL points to an unspecified address.");
  }
  if (isMappedOrCompatibleAddress(address)) {
    throw new SsrfError("IPv4-mapped IPv6 addresses aren't allowed in the base URL.");
  }
  if (protocol === "http:") {
    if (!allowPrivate) {
      throw new SsrfError("The base URL must use https. Only localhost works without it on.");
    }
    if (!isPrivateAddress(address) && !isLoopbackAddress(address)) {
      throw new SsrfError("http base URLs only work for localhost or private hosts.");
    }
    return;
  }
  if (isPrivateAddress(address) && !allowPrivate) {
    throw new SsrfError("That base URL points to a private address.");
  }
}

export type AssertBaseUrlOptions = {
  allowPrivate?: boolean;
  lookup?: LookupFn;
  env?: NodeJS.ProcessEnv;
};

type ResolvedAgentBaseUrl = {
  url: string;
  bareHost: string;
  allowPrivate: boolean;
  pinned: LookupAddress;
};

function rawAuthorityHost(raw: string): string | null {
  const match = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]*)/.exec(raw.trim());
  if (!match) return null;
  const authority = match[1];
  if (authority.includes("@")) return null;
  if (authority.startsWith("[")) {
    const end = authority.indexOf("]");
    return end > 0 ? authority.slice(0, end + 1) : null;
  }
  return authority.split(":")[0] || null;
}

function familyFor(address: string, fallback?: number): number {
  const detected = net.isIP(address);
  if (detected) return detected;
  return fallback === 6 ? 6 : 4;
}

async function resolveAgentBaseUrl(
  raw: string,
  options: AssertBaseUrlOptions = {},
): Promise<ResolvedAgentBaseUrl> {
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
  const literalFamily = net.isIP(bareHost);
  const lookup = options.lookup ?? defaultLookup;
  let addresses: LookupAddress[];
  if (literalFamily !== 0) {
    addresses = [{ address: bareHost, family: literalFamily }];
  } else if (hostIsLocalhost) {
    addresses = [{ address: "127.0.0.1", family: 4 }];
  } else {
    try {
      const rows = await lookup(bareHost);
      addresses = rows.map((row) => ({
        address: row.address,
        family: familyFor(row.address, row.family),
      }));
    } catch {
      throw new SsrfError("Couldn't look up that base URL's host.");
    }
  }
  if (addresses.length === 0) {
    throw new SsrfError("Couldn't look up that base URL's host.");
  }
  for (const entry of addresses) {
    validateResolvedAddress(entry.address, url.protocol, allowPrivate);
  }
  const rawHost = rawAuthorityHost(raw);
  if (rawHost) {
    const normalizedHost = hostname.toLowerCase().replace(/\.$/, "");
    const rawComparable = rawHost.toLowerCase().replace(/\.$/, "");
    if (rawComparable !== normalizedHost) {
      throw new SsrfError("Use a canonical hostname or IP address in the base URL.");
    }
  }

  const normalized = url.toString();
  return {
    url: normalized.endsWith("/") ? normalized.slice(0, -1) : normalized,
    bareHost,
    allowPrivate,
    pinned: addresses[0],
  };
}

/**
 * Validates a base URL and returns its normalized form (no trailing slash).
 * Resolves the hostname and checks every resolved address.
 */
export async function assertAgentBaseUrl(
  raw: string,
  options: AssertBaseUrlOptions = {},
): Promise<string> {
  return (await resolveAgentBaseUrl(raw, options)).url;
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

type FetchResult = { status: number; ok: boolean; headers: Headers; text: string };

function mapRequestError(
  error: unknown,
  externalSignal: AbortSignal | null | undefined,
): Error {
  if (error instanceof SsrfError) return error;
  if (externalSignal?.aborted) {
    return externalSignal.reason instanceof Error ? externalSignal.reason : new Error("Aborted.");
  }
  const message = error instanceof Error ? error.message : "";
  if (/timed out/i.test(message)) {
    return new ProviderNetworkError("The provider took too long to answer.");
  }
  return new ProviderNetworkError("Couldn't reach the provider.");
}

/**
 * Sends a guarded request with node:http(s) using the pinned validated address.
 * The original hostname stays on the URL for Host and TLS SNI, while the custom
 * lookup returns only the validated address (and re-checks it on every lookup).
 */
async function guardedRequest(
  rawUrl: string,
  init: RequestInit,
  options: FetchLimitsOptions,
): Promise<FetchResult> {
  const resolved = await resolveAgentBaseUrl(rawUrl, {
    allowPrivate: options.allowPrivate,
    lookup: options.lookup,
  });
  const target = new URL(resolved.url);
  const transport = target.protocol === "https:" ? https : http;
  const headers = new Headers(init.headers);
  headers.delete("host");
  const requestHeaders: Record<string, string> = {};
  headers.forEach((value, key) => {
    requestHeaders[key] = value;
  });
  requestHeaders.host = target.host;

  const expectedHost = resolved.bareHost.toLowerCase().replace(/\.$/, "");
  const pinned = resolved.pinned;
  const pinnedFamily = familyFor(pinned.address, pinned.family);
  const pinnedLookup = ((
    hostname: string,
    optionsOrCallback: unknown,
    maybeCallback?: unknown,
  ) => {
    const callback =
      typeof optionsOrCallback === "function"
        ? (optionsOrCallback as (...args: unknown[]) => void)
        : typeof maybeCallback === "function"
          ? (maybeCallback as (...args: unknown[]) => void)
          : null;
    const lookupOptions =
      typeof optionsOrCallback === "object" && optionsOrCallback !== null
        ? (optionsOrCallback as { all?: boolean })
        : {};
    if (!callback) return;
    const candidate = String(hostname).replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
    if (candidate !== expectedHost) {
      callback(new SsrfError("That base URL's host changed unexpectedly."));
      return;
    }
    try {
      validateResolvedAddress(pinned.address, target.protocol, resolved.allowPrivate);
    } catch (error) {
      callback(error instanceof Error ? error : new SsrfError());
      return;
    }
    if (lookupOptions.all) {
      callback(null, [{ address: pinned.address, family: pinnedFamily }]);
    } else {
      callback(null, pinned.address, pinnedFamily);
    }
  }) as unknown as http.RequestOptions["lookup"];

  const method = (init.method ?? "GET").toUpperCase();
  let body: Buffer | null = null;
  if (typeof init.body === "string") body = Buffer.from(init.body, "utf8");
  else if (init.body instanceof Uint8Array) body = Buffer.from(init.body);

  const maxBytes = options.maxBytes ?? PROVIDER_MAX_RESPONSE_BYTES;
  const { signal, cleanup } = combineAbortSignals(
    options.timeoutMs ?? PROVIDER_TIMEOUT_MS,
    options.signal,
  );

  return new Promise<FetchResult>((resolve, reject) => {
    let settled = false;
    let req: http.ClientRequest | null = null;
    let onAbort: (() => void) | null = null;
    const finalize = () => {
      if (onAbort) signal.removeEventListener("abort", onAbort);
      cleanup();
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      finalize();
      reject(error);
    };
    const succeed = (result: FetchResult) => {
      if (settled) return;
      settled = true;
      finalize();
      resolve(result);
    };

    try {
      req = transport.request(
        target,
        {
          method,
          headers: requestHeaders,
          lookup: pinnedLookup,
          agent: false,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400) {
            res.resume();
            req?.destroy();
            fail(new SsrfError("The provider redirected the request, which isn't allowed."));
            return;
          }
          const declaredHeader = res.headers["content-length"];
          const declaredText = Array.isArray(declaredHeader) ? declaredHeader[0] : declaredHeader;
          const declared = Number(declaredText ?? "");
          if (Number.isFinite(declared) && declared > maxBytes) {
            res.destroy();
            req?.destroy();
            fail(new ProviderNetworkError("The provider's response was too large."));
            return;
          }
          const chunks: Buffer[] = [];
          let total = 0;
          res.on("data", (chunk: Buffer) => {
            if (settled) return;
            total += chunk.length;
            if (total > maxBytes) {
              res.destroy();
              req?.destroy();
              fail(new ProviderNetworkError("The provider's response was too large."));
              return;
            }
            chunks.push(chunk);
          });
          res.on("end", () => {
            if (settled) return;
            const outHeaders = new Headers();
            for (const [key, value] of Object.entries(res.headers)) {
              if (Array.isArray(value)) outHeaders.set(key, value.join(", "));
              else if (value !== undefined) outHeaders.set(key, value);
            }
            succeed({
              status,
              ok: status >= 200 && status < 300,
              headers: outHeaders,
              text: Buffer.concat(chunks).toString("utf8"),
            });
          });
          res.on("error", (error) => {
            fail(mapRequestError(error, options.signal));
          });
        },
      );
      req.on("error", (error) => {
        fail(mapRequestError(error, options.signal));
      });
      onAbort = () => {
        const reason = signal.reason;
        const error = reason instanceof Error ? reason : new Error("Aborted.");
        req?.destroy(error);
        fail(mapRequestError(error, options.signal));
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
      if (body) req.write(body);
      req.end();
    } catch (error) {
      fail(mapRequestError(error, options.signal));
    }
  });
}

async function fetchUnguarded(
  rawUrl: string,
  init: RequestInit,
  options: FetchLimitsOptions,
): Promise<FetchResult> {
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

export async function fetchWithLimits(
  rawUrl: string,
  init: RequestInit,
  options: FetchLimitsOptions = {},
): Promise<FetchResult> {
  if (options.guard) return guardedRequest(rawUrl, init, options);
  return fetchUnguarded(rawUrl, init, options);
}

