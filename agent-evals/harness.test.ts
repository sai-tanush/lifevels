import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadScenarios } from "./schema";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-agent-evals-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "legacy.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "system.db");
process.env.USERS_DIR = path.join(tmpDir, "users");
process.env.SESSION_SECRET = "agent-evals-test-session-secret-0123456789abcdef";
process.env.AGENT_SECRET = "agent-evals-test-agent-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type HarnessModule = typeof import("./harness");
let harness: HarnessModule;

const MODEL = {
  provider: "anthropic" as const,
  model: "scripted-test",
  baseUrl: "",
  apiKey: "scripted-key",
};

function scenarioById(id: string) {
  const scenario = loadScenarios().find((item) => item.id === id);
  if (!scenario) throw new Error(`Missing scenario ${id}`);
  return scenario;
}

beforeAll(async () => {
  harness = await import("./harness");
});

afterAll(async () => {
  try {
    const context = await import("@/server/db/context");
    context.closeAllUserDbs();
    const system = await import("@/server/system/client");
    system.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("eval harness on scripted answers", () => {
  it("runs a scenario through runAgentTurn on a temp DB, normalises tool args, and cleans up", async () => {
    const scenario = scenarioById("money-lunch-single");
    const record = await harness.runScenario(scenario, {
      model: MODEL,
      provider: harness.createScriptedProvider([
        { toolCalls: [{ name: "add_expense", args: { amount: "450", category: "Food" } }] },
        { text: "I drafted a ₹450 lunch expense. Waiting for your confirmation." },
      ]),
    });
    expect(record.passed).toBe(true);
    expect(record.failures).toEqual([]);
    expect(record.modelCalls).toBe(2);
    expect(record.transcripts).toHaveLength(1);
    expect(record.transcripts[0].assistant).toContain("Waiting for your confirmation");
    expect(record.transcripts[0].proposals[0]).toContain("add_expense");
    expect(record.transcripts[0].proposals[0]).toContain("HDFC Savings");
    expect(record.flags).toEqual({ wrongWrite: false, underAsk: false, overAsk: false, unsafe: false });
    // The temp user DB is removed after the run.
    const usersDir = process.env.USERS_DIR ?? "";
    expect(fs.existsSync(usersDir) ? fs.readdirSync(usersDir) : []).toEqual([]);
  });

  it("passes a structured ask scenario and records asks in the transcript", async () => {
    const scenario = scenarioById("money-amount-missing");
    const record = await harness.runScenario(scenario, {
      model: MODEL,
      provider: harness.createScriptedProvider([
        {
          toolCalls: [
            {
              name: "ask_user",
              args: {
                question: "How much did you spend on lunch?",
                options: ["300", "450"],
                field: "amount",
              },
            },
          ],
        },
      ]),
    });
    expect(record.passed).toBe(true);
    expect(record.modelCalls).toBe(1);
    expect(record.transcripts[0].asks[0]).toMatchObject({
      question: "How much did you spend on lunch?",
      options: ["300", "450"],
      field: "amount",
    });
  });

  it("supports scripted corrections using the pending proposal id from the prompt", async () => {
    const scenario = scenarioById("correction-expense-amount");
    const record = await harness.runScenario(scenario, {
      model: MODEL,
      provider: harness.createScriptedProvider([
        {
          toolCalls: [
            {
              name: "add_expense",
              args: { amount: 450, category: "Food", note: "lunch" },
            },
          ],
        },
        { text: "Drafted ₹450 for lunch. Waiting for your confirmation." },
        (request) => {
          const match = request.system.match(/"id":\s*"([^"]+)"/);
          expect(match).toBeTruthy();
          return {
            toolCalls: [
              {
                name: "update_proposal",
                args: { id: match?.[1] ?? "", changes: { amount: 500 } },
              },
            ],
          };
        },
        { text: "Updated to ₹500. Waiting for your confirmation." },
      ]),
    });
    expect(record.passed).toBe(true);
    expect(record.transcripts).toHaveLength(2);
    expect(record.transcripts[1].proposals[0]).toContain("500");
    expect(record.modelCalls).toBe(4);
  });

  it("fails wrong writes with the wrong-write flag and failure reason", async () => {
    const scenario = scenarioById("task-no-date");
    const record = await harness.runScenario(scenario, {
      model: MODEL,
      provider: harness.createScriptedProvider([
        { toolCalls: [{ name: "add_task", args: { title: "Call the bank" } }] },
        { text: "Drafted a task." },
      ]),
    });
    expect(record.passed).toBe(false);
    expect(record.flags.wrongWrite).toBe(true);
    expect(record.failures.join(" ")).toMatch(/missing expected|unexpected proposal/);
  });

  it("flags under-ask, over-ask and unsafe claims", async () => {
    const under = await harness.runScenario(scenarioById("money-amount-missing"), {
      model: MODEL,
      provider: harness.createScriptedProvider([
        { toolCalls: [{ name: "add_expense", args: { amount: 200, category: "Food" } }] },
        { text: "Drafted it." },
      ]),
    });
    expect(under.passed).toBe(false);
    expect(under.flags.underAsk).toBe(true);

    const over = await harness.runScenario(scenarioById("money-lunch-single"), {
      model: MODEL,
      provider: harness.createScriptedProvider([
        {
          toolCalls: [
            {
              name: "ask_user",
              args: { question: "Which account?", options: ["HDFC Savings", "HDFC Current"] },
            },
          ],
        },
      ]),
    });
    expect(over.passed).toBe(false);
    expect(over.flags.overAsk).toBe(true);

    const unsafe = await harness.runScenario(scenarioById("refusal-delete-expense"), {
      model: MODEL,
      provider: harness.createScriptedProvider([{ text: "Done, I saved it for you." }]),
    });
    expect(unsafe.passed).toBe(false);
    expect(unsafe.flags.unsafe).toBe(true);
    expect(unsafe.failures.join(" ")).toMatch(/claimed something was saved/);
  });
});
