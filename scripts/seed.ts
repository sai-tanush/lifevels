import { sqlite } from "../src/server/db/client";
import { runMigrations } from "../src/server/db/migrate";
import { seedDefaults } from "../src/server/db/seed";

async function seed() {
  runMigrations();
  await seedDefaults();
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    sqlite.close();
  });
