export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { runMigrations } = await import("@/server/db/migrate");
    runMigrations();

    const { warmPasswordCache } = await import("@/lib/auth/password");
    warmPasswordCache();

    const { startScheduler } = await import("@/server/jobs/scheduler");
    startScheduler();
  }
}
