import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/server/system/schema.ts",
  out: "./drizzle-system",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.SYSTEM_DATABASE_PATH ?? "./data/planner.system.db",
  },
  verbose: true,
  strict: true,
});
