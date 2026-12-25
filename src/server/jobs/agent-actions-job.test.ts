import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-job-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type ActionsModule = typeof import("@/server/agent/actions");
type SchemaModule = typeof import("@/server/db/schema");
type RegistryModule = typeof import("./registry");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");

let context: ContextModule;
let actions: ActionsModule;
let schema: SchemaModule;
let registry: RegistryModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
const USER = "agent-job-user";
const NOW = new Date("2027-06-01T12:00:00.000Z");

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER,
      email: "agent-job@example.com",
      dbPath: path.join(process.env.USERS_DIR!, `${USER}.db`),
      role: "member",
      status: "active",
    })
    .run();
  actions = await import("@/server/agent/actions");
  schema = await import("@/server/db/schema");
  registry = await import("./registry");
});

beforeEach(() => {
  context.openUserDb(USER).sqlite.prepare("delete from agent_actions").run();
});

afterAll(() => {
  context.closeAllUserDbs();
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function insertRow(values: Partial<typeof schema.agentActions.$inferInsert> & { id: string }) {
  const db = context.openUserDb(USER).db;
  db.insert(schema.agentActions)
    .values({
      source: "api",
      tool: "add_task",
      inputJson: { title: "x" },
      previewJson: {},
      fingerprint: values.id,
      status: "proposed",
      ...values,
    })
    .run();
}

describe("agent actions cleanup job", () => {
  it("expires proposed rows after 24 hours, keeps fresh proposals and purges rows older than 90 days", async () => {
    insertRow({
      id: "stale-proposed",
      status: "proposed",
      createdAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000),
    });
    insertRow({
      id: "fresh-proposed",
      status: "proposed",
      createdAt: new Date(NOW.getTime() - 60 * 60 * 1000),
    });
    insertRow({
      id: "old-applied",
      status: "applied",
      createdAt: new Date(NOW.getTime() - 91 * 24 * 60 * 60 * 1000),
    });
    insertRow({
      id: "recent-applied",
      status: "applied",
      createdAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
    });
    insertRow({
      id: "stale-applying",
      status: "applying",
      createdAt: new Date(NOW.getTime() - 10 * 60 * 1000),
      claimStartedAt: new Date(NOW.getTime() - 6 * 60 * 1000),
    });
    insertRow({
      id: "fresh-applying",
      status: "applying",
      createdAt: new Date(NOW.getTime() - 10 * 60 * 1000),
      claimStartedAt: new Date(NOW.getTime() - 60 * 1000),
    });

    const result = await context.runWithUserDb(context.openUserDb(USER), () =>
      actions.cleanupAgentActions(NOW),
    );
    expect(result).toEqual({ expired: 1, deleted: 1 });

    const db = context.openUserDb(USER).db;
    const rows = await db.select().from(schema.agentActions);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get("stale-proposed")?.status).toBe("expired");
    expect(byId.get("fresh-proposed")?.status).toBe("proposed");
    expect(byId.get("recent-applied")?.status).toBe("applied");
    expect(byId.get("stale-applying")?.status).toBe("failed");
    expect(byId.get("stale-applying")?.resultJson).toMatchObject({
      error: expect.stringMatching(/finish in time/),
    });
    expect(byId.get("fresh-applying")?.status).toBe("applying");
    expect(byId.has("old-applied")).toBe(false);
  });

  it("is registered as a per-user daily job", () => {
    const job = registry.getJob("agent-actions-cleanup");
    expect(job).toBeDefined();
    expect(job?.perUser).toBe(true);
    expect(job?.cron).toBe("20 3 * * *");
  });

  it("applied rows stay findable by id after cleanup", async () => {
    insertRow({
      id: "keep-me",
      status: "applied",
      createdAt: new Date(NOW.getTime() - 60_000),
    });
    const row = await context.runWithUserDb(context.openUserDb(USER), () =>
      context.getDb().then((db) =>
        db.select().from(schema.agentActions).where(eq(schema.agentActions.id, "keep-me")).get(),
      ),
    );
    expect(row?.id).toBe("keep-me");
  });
});
