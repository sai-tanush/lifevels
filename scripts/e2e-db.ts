import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";
import { CHANGELOG_VERSION } from "../src/lib/changelog";

const command = process.argv[2] ?? "reset";
const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const devMailDir = path.resolve(
  process.cwd(),
  process.env.DEV_MAIL_DIR?.trim() || "./data/e2e-dev-mail",
);
const systemDbPath = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : dbPath.replace(/\.db$/i, ".system.db");
const usersDir = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : dbPath.replace(/\.db$/i, "-users");
const backupDir = path.resolve(
  process.cwd(),
  process.env.BACKUP_DIR?.trim() || "./data/e2e-backups",
);

function seed(env: NodeJS.ProcessEnv): void {
  const result = spawnSync("npx", ["tsx", "scripts/seed.ts"], {
    stdio: "inherit",
    env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  // The seeded owner database stands in for an existing planner, not a fresh
  // sign-up, so it skips the welcome wizard and the What's new card.
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const upsert = sqlite.prepare(
      "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
    );
    upsert.run("onboarding.status", "completed", Date.now());
    upsert.run("whatsnew.seen_version", CHANGELOG_VERSION, Date.now());
  } finally {
    sqlite.close();
  }
}

if (command === "reset") {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
    fs.rmSync(`${systemDbPath}${suffix}`, { force: true });
  }
  fs.rmSync(usersDir, { recursive: true, force: true });
  fs.rmSync(devMailDir, { recursive: true, force: true });
  fs.rmSync(backupDir, { recursive: true, force: true });
  console.log(`E2E database reset: ${dbPath}`);
  console.log(`E2E system database reset: ${systemDbPath}`);
  console.log(`E2E users directory cleared: ${usersDir}`);
  console.log(`E2E dev mail cleared: ${devMailDir}`);
  console.log(`E2E backups cleared: ${backupDir}`);
} else if (command === "seed") {
  seed(process.env);
  console.log(`E2E database seeded: ${dbPath}`);
} else {
  console.error(`Unknown command: ${command}. Use "reset" or "seed".`);
  process.exit(1);
}
