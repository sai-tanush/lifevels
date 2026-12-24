export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { runSystemMigrations } = await import("@/server/system/migrate");
    runSystemMigrations();

    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { reportEnv } = await import("@/lib/env");
      reportEnv();
    }

    const { runMigrations } = await import("@/server/db/migrate");
    runMigrations();

    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { seedDefaultsOnFirstBoot } = await import("@/server/db/seed");
      seedDefaultsOnFirstBoot();
    }

    const { warmPasswordCache } = await import("@/lib/auth/password");
    warmPasswordCache();

    const { captureRequestError } = await import("@/server/admin/errors/capture");
    (globalThis as typeof globalThis & { __planvellCaptureRequestError?: typeof captureRequestError })
      .__planvellCaptureRequestError = captureRequestError;

    const { startScheduler } = await import("@/server/jobs/scheduler");
    startScheduler();
  }
}

type ErrorCaptureRequest = Readonly<{
  path: string;
  method: string;
  headers: Record<string, string | string[] | undefined>;
}>;

type ErrorCaptureContext = Readonly<{ routeType?: string; routePath?: string }>;

type ErrorCaptureHandler = (
  error: unknown,
  request: ErrorCaptureRequest,
  context: ErrorCaptureContext,
) => unknown;

/**
 * Next calls this for uncaught errors in route handlers, RSC renders and
 * server actions. register() installs the Node-only capture hook (with
 * redaction and grouping) on globalThis so the edge instrumentation bundle
 * never imports better-sqlite3.
 */
export async function onRequestError(
  error: unknown,
  request: ErrorCaptureRequest,
  context: ErrorCaptureContext,
): Promise<void> {
  try {
    const capture = (
      globalThis as typeof globalThis & {
        __planvellCaptureRequestError?: ErrorCaptureHandler;
      }
    ).__planvellCaptureRequestError;
    if (capture) capture(error, request, context);
  } catch {
    // Error capture must never interfere with Next's error handling.
  }
}
