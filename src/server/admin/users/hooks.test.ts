import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-users-hooks-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "admin-users-hooks-secret-0123456789abcdef";
process.env.AGENT_SECRET = "admin-users-hooks-agent-secret-0123456789abcdef";

type ContextModule = typeof import("@/server/db/context");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type MutationsModule = typeof import("./mutations");
type AutoApplyModule = typeof import("@/server/agent/auto-apply");
type ModelSettingsModule = typeof import("@/server/agent/model-settings");

let context: ContextModule;
let schema: SchemaModule;
let client: ClientModule;
let mutations: MutationsModule;
let autoApply: AutoApplyModule;
let modelSettings: ModelSettingsModule;

const OWNER = "hooks-owner";
const USER = "hooks-user";

function createUser(id: string, email: string, role: "owner" | "member") {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(process.env.USERS_DIR!, `${id}.db`),
      role,
      status: "active",
      emailVerifiedAt: new Date(),
    })
    .run();
}

function seedUserAgentSettings() {
  const userDb = context.openUserDb(USER);
  userDb.sqlite.exec(`
    insert or replace into settings (key, value, updated_at) values
      ('agent.auto_apply_enabled', 'true', unixepoch() * 1000),
      ('agent.auto_apply_tools', '["add_task"]', unixepoch() * 1000),
      ('agent.auto_apply_daily_cap', '30', unixepoch() * 1000),
      ('agent.daily_cap', '100', unixepoch() * 1000)
  `);
  return userDb;
}

function asUser<T>(fn: () => Promise<T> | T): Promise<T> {
  return Promise.resolve(context.runWithUserDb(context.openUserDb(USER), fn));
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  mutations = await import("./mutations");
  autoApply = await import("@/server/agent/auto-apply");
  modelSettings = await import("@/server/agent/model-settings");
});

beforeEach(() => {
  context.closeAllUserDbs();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.users).run();
  fs.rmSync(path.join(tmpDir, "planner-users"), { recursive: true, force: true });
  createUser(OWNER, "hooks-owner@example.com", "owner");
  createUser(USER, "hooks-user@example.com", "member");
  seedUserAgentSettings();
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin agent overrides enforce on read paths", () => {
  it("forces auto-apply off and restores the user's own setting when cleared", async () => {
    expect(await asUser(() => autoApply.getAgentAutoApplySettings())).toMatchObject({
      enabled: true,
      tools: ["add_task"],
      dailyCap: 30,
    });
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_task"))).toBe(true);

    expect(
      mutations.setUserAgentAutoApplyOff({ actorId: OWNER, targetId: USER, off: true }),
    ).toEqual({ ok: true });
    expect(await asUser(() => autoApply.getAgentAutoApplySettings())).toMatchObject({
      enabled: false,
      tools: ["add_task"],
    });
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_task"))).toBe(false);

    expect(
      mutations.setUserAgentAutoApplyOff({ actorId: OWNER, targetId: USER, off: false }),
    ).toEqual({ ok: true });
    expect(await asUser(() => autoApply.getAgentAutoApplySettings())).toMatchObject({ enabled: true });
    expect(await asUser(() => autoApply.shouldAutoApplyInApp("add_task"))).toBe(true);
  });

  it("caps the daily model call cap with the lower of admin and user values", async () => {
    expect(await asUser(() => modelSettings.getAgentModelSettings())).toMatchObject({ dailyCap: 100 });

    // A higher admin ceiling never raises a lower user cap.
    await asUser(() =>
      modelSettings.saveAgentModelSettings({
        provider: "anthropic",
        model: "test-model",
        baseUrl: "",
        dailyCap: 20,
        enabled: true,
        apiKey: "sk-test-key",
      }),
    );
    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: USER, dailyCap: 50 }),
    ).toEqual({ ok: true });
    expect(await asUser(() => modelSettings.getAgentModelSettings())).toMatchObject({ dailyCap: 20 });

    // A lower admin ceiling caps a higher user cap, including the Settings read path.
    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: USER, dailyCap: 7 }),
    ).toEqual({ ok: true });
    expect(await asUser(() => modelSettings.getAgentModelSettings())).toMatchObject({ dailyCap: 7 });
    expect(await asUser(() => modelSettings.getAgentModelRuntime())).toMatchObject({ dailyCap: 7 });

    // Clearing the admin cap returns to the user's own value.
    expect(
      mutations.setUserAgentDailyCap({ actorId: OWNER, targetId: USER, dailyCap: null }),
    ).toEqual({ ok: true });
    expect(await asUser(() => modelSettings.getAgentModelSettings())).toMatchObject({ dailyCap: 20 });
  });
});
