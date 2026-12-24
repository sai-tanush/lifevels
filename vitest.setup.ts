import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Every unit-test process gets unique temp database paths before any module
// import, so no test can open or create the owner's data/planner.db.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-vitest-"));
process.env.DATABASE_PATH = path.join(tempDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tempDir, "planner.system.db");
process.env.USERS_DIR = path.join(tempDir, "planner-users");

process.on("exit", () => {
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // best effort cleanup
  }
});
