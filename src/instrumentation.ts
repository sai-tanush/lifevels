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

    const { startScheduler } = await import("@/server/jobs/scheduler");
    startScheduler();
  }
}
