import { NextResponse } from "next/server";
import { AGENT_DISABLED_MESSAGE } from "./kill-switch";
import {
  AgentConflictError,
  AgentForbiddenError,
  AgentNotFoundError,
  AgentRateLimitError,
  AgentUnauthorizedError,
  AmbiguousError,
  ToolError,
  ToolInputError,
} from "./errors";

export function jsonNoStore(body: unknown, init: { status?: number; headers?: HeadersInit } = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  return NextResponse.json(body, { status: init.status ?? 200, headers });
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

export function agentErrorResponse(error: unknown): NextResponse {
  if (error instanceof AmbiguousError) {
    return jsonNoStore({
      status: "ambiguous",
      field: error.field,
      query: error.query,
      candidates: error.candidates,
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof AgentRateLimitError) {
    return jsonNoStore(errorBody(error.code, error.message), {
      status: 429,
      headers: { "Retry-After": String(Math.max(1, Math.ceil(error.retryAfterMs / 1000))) },
    });
  }
  if (error instanceof ToolInputError) {
    return jsonNoStore(errorBody(error.code, error.message), { status: 400 });
  }
  if (error instanceof AgentUnauthorizedError) {
    return jsonNoStore(errorBody(error.code, error.message), { status: 401 });
  }
  if (error instanceof AgentForbiddenError) {
    return jsonNoStore(errorBody(error.code, error.message), { status: 403 });
  }
  if (error instanceof AgentNotFoundError) {
    return jsonNoStore(errorBody(error.code, error.message), { status: 404 });
  }
  if (error instanceof AgentConflictError) {
    return jsonNoStore(errorBody(error.code, error.message), { status: 409 });
  }
  if (error instanceof ToolError) {
    return jsonNoStore(errorBody(error.code, error.message), { status: error.status });
  }
  console.error("[agent] unexpected error:", error instanceof Error ? error.message : "unknown");
  return jsonNoStore(errorBody("internal_error", "Something went wrong."), { status: 500 });
}

export function agentDisabledResponse(): NextResponse {
  return jsonNoStore(errorBody("not_found", "Not found."), { status: 404 });
}

/** Response when the global admin kill switch is on. */
export function agentKillSwitchResponse(): NextResponse {
  return jsonNoStore(errorBody("agent_disabled", AGENT_DISABLED_MESSAGE), { status: 503 });
}

export function agentNotFoundResponse(): NextResponse {
  return jsonNoStore(errorBody("not_found", "Not found."), { status: 404 });
}
