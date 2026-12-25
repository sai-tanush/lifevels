import { NextResponse, type NextRequest } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateAgentBearer, isAgentEnabled, type AgentAuth } from "@/server/agent/http-auth";
import {
  agentDisabledResponse,
  agentErrorResponse,
  agentKillSwitchResponse,
  errorBody,
  jsonNoStore,
} from "@/server/agent/http";
import { createLifevelsMcpServer, MCP_BODY_LIMIT_BYTES } from "@/server/agent/mcp";
import { isAgentDisabled } from "@/server/agent/kill-switch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LOOPBACK_HOSTNAMES = ["localhost", "127.0.0.1", "::1"];

function normalizeHostname(hostname: string): string {
  const lower = hostname.toLowerCase();
  return lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
}

function normalizeAppUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function parseHostHeader(raw: string | null): { hostname: string; host: string } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s/]/.test(trimmed)) return null;
  try {
    const parsed = new URL(`http://${trimmed}`);
    return { hostname: normalizeHostname(parsed.hostname), host: trimmed.toLowerCase() };
  } catch {
    return null;
  }
}

function allowedHostnames(): Set<string> {
  const allowed = new Set<string>(LOOPBACK_HOSTNAMES);
  const appUrl = normalizeAppUrl(process.env.APP_URL);
  if (appUrl) allowed.add(normalizeHostname(new URL(appUrl).hostname));
  return allowed;
}

function forbiddenResponse(message: string): NextResponse {
  return jsonNoStore(errorBody("forbidden", message), { status: 403 });
}

/**
 * DNS-rebinding guard: only the app's host and loopback hosts are accepted,
 * and a browser Origin (when present) must be APP_URL or the same loopback
 * origin.
 */
function validateOriginAndHost(request: NextRequest): NextResponse | null {
  const host = parseHostHeader(request.headers.get("host"));
  if (!host) return forbiddenResponse("Invalid host.");
  if (!allowedHostnames().has(host.hostname)) {
    if (!normalizeAppUrl(process.env.APP_URL)) {
      return forbiddenResponse("Set APP_URL to this server's address to use MCP.");
    }
    return forbiddenResponse("Invalid host.");
  }

  const originHeader = request.headers.get("origin");
  if (originHeader === null || originHeader.trim() === "") return null;
  let origin: URL;
  try {
    origin = new URL(originHeader.trim());
  } catch {
    return forbiddenResponse("Cross-site request blocked.");
  }
  if (origin.protocol !== "http:" && origin.protocol !== "https:") {
    return forbiddenResponse("Cross-site request blocked.");
  }
  const appUrl = normalizeAppUrl(process.env.APP_URL);
  if (appUrl) {
    return origin.origin === appUrl ? null : forbiddenResponse("Cross-site request blocked.");
  }
  if (!LOOPBACK_HOSTNAMES.includes(host.hostname)) {
    return forbiddenResponse("Cross-site request blocked.");
  }
  try {
    const requestOrigin = new URL(`${origin.protocol}//${host.host}`).origin;
    if (origin.origin === requestOrigin) return null;
  } catch {
    // Fall through to rejection.
  }
  return forbiddenResponse("Cross-site request blocked.");
}

function resolveAppUrl(request: NextRequest): string {
  const fromEnv = normalizeAppUrl(process.env.APP_URL);
  if (fromEnv) return fromEnv;
  try {
    return new URL(request.url).origin;
  } catch {
    return "http://localhost:4120";
  }
}

async function readBoundedBody(
  request: Request,
  limitBytes: number,
): Promise<{ ok: true; text: string } | { ok: false }> {
  const declared = request.headers.get("content-length");
  if (declared) {
    const length = Number(declared);
    if (Number.isFinite(length) && length > limitBytes) return { ok: false };
  }
  if (!request.body) return { ok: true, text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limitBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

function payloadTooLargeResponse(): NextResponse {
  return jsonNoStore(
    {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: "Request body must be 256 KB or smaller." },
    },
    { status: 413 },
  );
}

export async function GET() {
  if (!isAgentEnabled()) return agentDisabledResponse();
  if (isAgentDisabled()) return agentKillSwitchResponse();
  return new NextResponse("Method not allowed. Use POST with JSON-RPC.", {
    status: 405,
    headers: {
      Allow: "POST",
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

export async function POST(request: NextRequest) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  if (isAgentDisabled()) return agentKillSwitchResponse();
  const blocked = validateOriginAndHost(request);
  if (blocked) return blocked;

  let auth: AgentAuth;
  try {
    auth = await authenticateAgentBearer(request);
  } catch (error) {
    return agentErrorResponse(error);
  }

  let body: { ok: true; text: string } | { ok: false };
  try {
    body = await readBoundedBody(request, MCP_BODY_LIMIT_BYTES);
  } catch {
    return jsonNoStore(errorBody("invalid_body", "Could not read the request body."), {
      status: 400,
    });
  }
  if (!body.ok) return payloadTooLargeResponse();

  const headers = new Headers(request.headers);
  headers.set("content-length", String(new TextEncoder().encode(body.text).byteLength));
  const forwarded = new Request(request.url, {
    method: "POST",
    headers,
    body: body.text,
  });

  const server = createLifevelsMcpServer({ auth, appUrl: resolveAppUrl(request) });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MCP_BODY_LIMIT_BYTES,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(forwarded);
    const responseHeaders = new Headers(response.headers);
    responseHeaders.set("Cache-Control", "no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error(
      "[agent] mcp request failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonNoStore(errorBody("internal_error", "Something went wrong."), { status: 500 });
  } finally {
    try {
      await server.close();
    } catch {
      // Already closed.
    }
  }
}
