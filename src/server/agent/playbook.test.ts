import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AGENT_PROMPT_VERSION,
  CATEGORY_HINTS,
  PLAYBOOK_EXAMPLES,
  PLAYBOOK_STEPS,
  TOOL_PLAYBOOK,
  toolSlotSummary,
} from "./playbook";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-agent-playbook-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type ToolsModule = typeof import("./tools");
let tools: ToolsModule;

beforeAll(async () => {
  tools = await import("./tools");
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("agent playbook data", () => {
  it("has a slot entry for every registry write/money tool", () => {
    const writeTools = tools.listTools()
      .filter((tool) => !tool.chatOnly && (tool.risk === "write" || tool.risk === "money"))
      .map((tool) => tool.name)
      .sort();
    expect(Object.keys(TOOL_PLAYBOOK).sort()).toEqual(writeTools);
    for (const entry of Object.values(TOOL_PLAYBOOK)) {
      expect(entry.intent.length).toBeGreaterThan(5);
      const names = entry.slots.map((slot) => slot.name);
      expect(new Set(names).size).toBe(names.length);
      for (const slot of entry.slots) {
        expect(slot.resolve.length).toBeGreaterThan(3);
        if (slot.required) {
          expect(slot.askWhen, `${entry.tool}.${slot.name} should say when to ask`).toBeTruthy();
        }
      }
      expect(entry.slots.some((slot) => slot.required)).toBe(true);
    }
  });

  it("covers the key slot rules from the spec", () => {
    expect(TOOL_PLAYBOOK.add_expense.slots.find((slot) => slot.name === "amount")).toMatchObject({
      required: true,
    });
    expect(TOOL_PLAYBOOK.add_expense.slots.find((slot) => slot.name === "account")).toBeTruthy();
    expect(TOOL_PLAYBOOK.add_expense.slots.find((slot) => slot.name === "category")).toBeTruthy();
    expect(TOOL_PLAYBOOK.add_task.slots.find((slot) => slot.name === "title")).toMatchObject({
      required: true,
    });
    expect(TOOL_PLAYBOOK.add_task.slots.find((slot) => slot.name === "dueDate")).toMatchObject({
      required: false,
    });
    expect(TOOL_PLAYBOOK.complete_task.slots.find((slot) => slot.name === "task")).toMatchObject({
      required: true,
    });
    expect(TOOL_PLAYBOOK.log_workout.slots.find((slot) => slot.name === "sets")).toMatchObject({
      required: true,
    });
    expect(CATEGORY_HINTS.lunch).toBe("Food");
  });

  it("defines the numbered walkthrough and 4 to 6 worked examples", () => {
    expect(PLAYBOOK_STEPS.map((step) => step.title)).toEqual([
      "Understand",
      "Split intents",
      "Fill slots per intent",
      "Decide",
      "Never",
      "Report",
      "Unsupported",
    ]);
    expect(PLAYBOOK_STEPS.every((step) => step.rules.length > 0)).toBe(true);
    expect(PLAYBOOK_EXAMPLES.length).toBeGreaterThanOrEqual(4);
    expect(PLAYBOOK_EXAMPLES.length).toBeLessThanOrEqual(6);
    const titles = PLAYBOOK_EXAMPLES.map((example) => example.title).join(" | ");
    expect(titles).toMatch(/multi-intent/i);
    expect(titles).toMatch(/amount missing/i);
    expect(titles).toMatch(/ambiguous account/i);
    expect(titles).toMatch(/correction/i);
    expect(titles).toMatch(/delete/i);
    expect(titles).toMatch(/injection/i);
  });

  it("keeps the slot summary compact and versioned at 2", () => {
    expect(AGENT_PROMPT_VERSION).toBe(2);
    const summary = toolSlotSummary();
    expect(summary).toContain("add_expense:");
    expect(summary).toContain("add_task:");
    expect(summary.length).toBeLessThan(4500);
  });
});
