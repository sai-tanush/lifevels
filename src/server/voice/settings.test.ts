import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-voice-settings-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "voice-test-session-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SystemClient = typeof import("@/server/system/client");
type SystemSchema = typeof import("@/server/system/schema");
type VoiceModule = typeof import("./settings");

let context: ContextModule;
let systemClient: SystemClient;
let systemSchema: SystemSchema;
let voice: VoiceModule;
const USER = "voice-settings-user";

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  context = await import("@/server/db/context");
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER,
      email: "voice-settings@example.com",
      dbPath: path.join(process.env.USERS_DIR!, `${USER}.db`),
      role: "member",
      status: "active",
    })
    .run();
  voice = await import("./settings");
});

beforeEach(() => {
  context.openUserDb(USER).sqlite.prepare("delete from settings where key like 'voice.%'").run();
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

function withUser<T>(fn: () => Promise<T>): Promise<T> {
  return context.runWithUserDb(context.openUserDb(USER), fn);
}

describe("voice settings persistence", () => {
  it("returns safe defaults when nothing is saved", async () => {
    const settings = await withUser(() => voice.getVoiceSettings());
    expect(settings).toEqual({
      engine: "on-device",
      model: "whisper-base",
      language: "auto",
      autoSend: false,
    });
  });

  it("saves and reads every field", async () => {
    await withUser(() =>
      voice.saveVoiceSettings({
        engine: "browser",
        model: "moonshine-tiny",
        language: "hi",
        autoSend: true,
      }),
    );
    const saved = await withUser(() => voice.getVoiceSettings());
    expect(saved).toEqual({
      engine: "browser",
      model: "moonshine-tiny",
      language: "hi",
      autoSend: true,
    });
    await withUser(() =>
      voice.saveVoiceSettings({
        engine: "off",
        model: "whisper-small",
        language: "en",
        autoSend: false,
      }),
    );
    const updated = await withUser(() => voice.getVoiceSettings());
    expect(updated).toEqual({
      engine: "off",
      model: "whisper-small",
      language: "en",
      autoSend: false,
    });
  });

  it("rejects invalid values instead of writing them", async () => {
    await expect(
      withUser(() =>
        voice.saveVoiceSettings({
          engine: "cloud" as never,
          model: "whisper-base",
          language: "auto",
          autoSend: false,
        }),
      ),
    ).rejects.toThrow("Choose a voice engine.");
    await expect(
      withUser(() =>
        voice.saveVoiceSettings({
          engine: "on-device",
          model: "missing-model" as never,
          language: "auto",
          autoSend: false,
        }),
      ),
    ).rejects.toThrow("Choose a voice model.");
    await expect(
      withUser(() =>
        voice.saveVoiceSettings({
          engine: "on-device",
          model: "whisper-base",
          language: "fr" as never,
          autoSend: false,
        }),
      ),
    ).rejects.toThrow("Choose a voice language.");
    const settings = await withUser(() => voice.getVoiceSettings());
    expect(settings.engine).toBe("on-device");
  });

  it("falls back to defaults when stored values are corrupt", async () => {
    const sqlite = context.openUserDb(USER).sqlite;
    sqlite
      .prepare("insert into settings (key, value) values ('voice.engine', 'bad'), ('voice.model', 'bad'), ('voice.language', 'bad'), ('voice.auto_send', 'bad')")
      .run();
    const settings = await withUser(() => voice.getVoiceSettings());
    expect(settings).toEqual({
      engine: "on-device",
      model: "whisper-base",
      language: "auto",
      autoSend: false,
    });
  });

  it("removes a single setting row", async () => {
    await withUser(() =>
      voice.saveVoiceSettings({
        engine: "browser",
        model: "whisper-tiny",
        language: "en",
        autoSend: true,
      }),
    );
    await withUser(() => voice.removeVoiceSetting("voice.engine"));
    const settings = await withUser(() => voice.getVoiceSettings());
    expect(settings.engine).toBe("on-device");
    expect(settings.model).toBe("whisper-tiny");
  });
});
