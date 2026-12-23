"use client";

import * as React from "react";

const MAX_BEACON_BYTES = 3900;
const MAX_MESSAGE = 1800;
const MAX_STACK = 3000;
const reportedErrors = new WeakSet<object>();

type ReportPayload = {
  name: string;
  message: string;
  stack: string;
  route: string;
};

function describe(error: unknown): ReportPayload {
  const route =
    typeof window !== "undefined" ? window.location.pathname.slice(0, 300) : "";
  if (error instanceof Error) {
    return {
      name: error.name || "Error",
      message: error.message || String(error),
      stack: error.stack || "",
      route,
    };
  }
  if (error && typeof error === "object") {
    const record = error as { name?: unknown; message?: unknown; stack?: unknown };
    const name = typeof record.name === "string" && record.name.trim() ? record.name : "Error";
    const message =
      typeof record.message === "string" && record.message
        ? record.message
        : String(record.message ?? error);
    return {
      name,
      message: message || "Unknown error",
      stack: typeof record.stack === "string" ? record.stack : "",
      route,
    };
  }
  return {
    name: "Error",
    message: error === undefined || error === null ? "Unknown error" : String(error),
    stack: "",
    route,
  };
}

function encodeBody(payload: ReportPayload): string {
  let message = payload.message.slice(0, MAX_MESSAGE);
  let stack = payload.stack.slice(0, MAX_STACK);
  const route = payload.route.slice(0, 300);
  const encoder = new TextEncoder();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const body = JSON.stringify({
      name: payload.name.slice(0, 120),
      message,
      stack,
      route,
    });
    if (encoder.encode(body).byteLength <= MAX_BEACON_BYTES) return body;
    message = message.slice(0, Math.max(120, Math.floor(message.length * 0.7)));
    stack = stack.slice(0, Math.max(0, Math.floor(stack.length * 0.7)));
  }
  return JSON.stringify({
    name: payload.name.slice(0, 120),
    message: message.slice(0, 200) || "Error",
    stack: "",
    route,
  });
}

/** Sends one redacted client error report; failures are always swallowed. */
export function reportClientError(error: unknown, route?: string): void {
  try {
    if (typeof window === "undefined") return;
    if (error && typeof error === "object") {
      if (reportedErrors.has(error)) return;
      reportedErrors.add(error);
    }
    const payload = describe(error);
    if (route) payload.route = route.slice(0, 300);
    const body = encodeBody(payload);
    void fetch("/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {
      // Error reporting must never break the page.
    });
  } catch {
    // Error reporting must never break the page.
  }
}

/**
 * Mounted once in the Life OS layout to forward `window` errors and unhandled
 * rejections to `/api/errors`. Also mounted by error boundaries with `error`
 * to report caught render errors.
 */
export function ErrorBeacon({
  error,
  route,
}: {
  error?: unknown;
  route?: string;
}) {
  React.useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (event.error !== undefined && event.error !== null) {
        reportClientError(event.error);
        return;
      }
      const stack = event.filename
        ? `at ${event.filename}:${event.lineno}:${event.colno}`
        : "";
      reportClientError({
        name: "Error",
        message: event.message || "Script error",
        stack,
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      reportClientError(event.reason ?? new Error("Unhandled promise rejection"));
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  React.useEffect(() => {
    if (error !== undefined && error !== null) {
      reportClientError(error, route);
    }
  }, [error, route]);

  return null;
}
