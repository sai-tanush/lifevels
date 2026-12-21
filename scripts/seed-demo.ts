import fs from "node:fs";
import path from "node:path";

const DEMO_DB = "./data/demo.db";

function demoPath(): string {
  const raw = process.env.DATABASE_PATH?.trim() || DEMO_DB;
  const normalized = raw.replace(/\\/g, "/");
  if (!normalized.endsWith("data/demo.db")) {
    throw new Error(
      `Refusing to seed demo data into DATABASE_PATH=${raw}. Use DATABASE_PATH=./data/demo.db.`,
    );
  }
  return path.resolve(process.cwd(), raw);
}

function resetDemoDb(absPath: string): void {
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${absPath}${suffix}`, { force: true });
  }
}

export async function seedDemo(): Promise<void> {
  const dbFile = demoPath();
  resetDemoDb(dbFile);
  process.env.DATABASE_PATH = dbFile;

  const { db, sqlite } = await import("../src/server/db/client");
  const { runMigrations } = await import("../src/server/db/migrate");
  const { seedDemoData } = await import("../src/server/services/demo-seed");
  runMigrations();
  const counts = await seedDemoData(db);
  console.log("Demo seed complete:", { database: dbFile, ...counts });
  sqlite.close();
}

seedDemo().catch((error) => {
  console.error("Demo seed failed:", error);
  process.exitCode = 1;
});
