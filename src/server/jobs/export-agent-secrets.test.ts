import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-export-agent-"));
const PLAINTEXT_KEY = "sk-export-plaintext-marker-should-not-leak";
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SESSION_SECRET = "export-agent-test-session-secret-0123456789abcdef";
delete process.env.AGENT_SECRET;

let exportMod: typeof import("./export");
let dbMod: typeof import("@/server/db/client");
let cryptoMod: typeof import("@/server/agent/crypto");

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  dbMod = await import("@/server/db/client");
  exportMod = await import("./export");
  cryptoMod = await import("@/server/agent/crypto");
  const ciphertext = cryptoMod.encryptAgentKey(PLAINTEXT_KEY);
  const sqlite = dbMod.sqlite;
  const insert = sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)");
  insert.run("timezone", "Asia/Kolkata");
  insert.run("agent.provider", "openai_compatible");
  insert.run("agent.model", "test-model");
  insert.run("agent.base_url", "https://provider.example/v1");
  insert.run("agent.daily_cap", "100");
  insert.run("agent.enabled", "true");
  insert.run("agent.voice_language", "en-IN");
  insert.run("agent.key_enc", ciphertext);
  insert.run("agent.key_last4", "Z9Q8");
  sqlite
    .prepare(
      "INSERT INTO agent_messages (id, conversation_id, role, content, proposal_ids_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run("msg-1", "conv-export-1", "user", "User chat export marker", "[]", Date.now());
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("export excludes agent model keys", () => {
  it("leaves agent settings and key material out of the JSON export", async () => {
    const data = await exportMod.exportAllTables();
    const settingsRows = data.tables.settings as Array<Record<string, unknown>>;
    expect(settingsRows.map((row) => row.key)).toEqual(["timezone"]);
    expect(settingsRows[0].value).toBe("Asia/Kolkata");
    const json = JSON.stringify(data);
    expect(json).not.toContain("agent.key_enc");
    expect(json).not.toContain("agent.key_last4");
    expect(json).not.toContain("agent.provider");
    expect(json).not.toContain("v1.");
    expect(json).not.toContain("Z9Q8");
    expect(json).not.toContain(PLAINTEXT_KEY);
    // Conversation content is user content, so it stays in the normal content export.
    expect(json).toContain("User chat export marker");
  });

  it("leaves agent settings and key material out of every CSV file", async () => {
    const rows = await exportMod.exportTableRows("settings");
    expect(rows.map((row) => row.key)).toEqual(["timezone"]);
    const zip = await JSZip.loadAsync(await exportMod.exportCsvZip());
    let allCsv = "";
    for (const name of Object.keys(zip.files)) {
      if (zip.files[name].dir) continue;
      allCsv += await zip.file(name)!.async("string");
    }
    expect(allCsv).not.toContain("agent.key_enc");
    expect(allCsv).not.toContain("agent.key_last4");
    expect(allCsv).not.toContain("agent.provider");
    expect(allCsv).not.toContain("Z9Q8");
    expect(allCsv).not.toContain(PLAINTEXT_KEY);
    expect(allCsv).not.toContain("v1.");
    const settingsCsv = await zip.file("settings.csv")!.async("string");
    expect(settingsCsv).toContain("timezone,Asia/Kolkata");
    expect(settingsCsv.split(/\r?\n/).filter(Boolean)).toHaveLength(2);
    const messagesCsv = await zip.file("agent_messages.csv")!.async("string");
    expect(messagesCsv).toContain("User chat export marker");
  });
});
