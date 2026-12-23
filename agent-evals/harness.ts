import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { addDays } from "@/lib/dates";
import type { AgentProviderId } from "@/lib/agent-models";
import { runAgentTurn, type AgentTurnProvider } from "@/server/agent/loop";
import { saveAgentModelSettings } from "@/server/agent/model-settings";
import { getDb, closeUserDb, openUserDb, runWithUserDb } from "@/server/db/context";
import * as schema from "@/server/db/schema";
import { getTool } from "@/server/agent/tools";
import { systemDb } from "@/server/system/client";
import { runSystemMigrations } from "@/server/system/migrate";
import * as systemSchema from "@/server/system/schema";
import { createAccount } from "@/server/services/accounts";
import { createTransaction } from "@/server/services/finance";
import { createTask } from "@/server/services/tasks";
import { FIXTURES, fixtureNow, type AgentEvalFixture } from "./fixtures";
import type { AgentEvalScenario } from "./schema";
import {
  evaluateExpectations,
  type AskRecord,
  type ProposalRecord,
  type RunRecord,
  type TranscriptTurn,
} from "./matcher";
import type { ChatRequest, ChatResponse } from "@/server/agent/providers/types";

export type ModelConfig = {
  provider: AgentProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
};

export type ScriptStep =
  | {
      text?: string;
      toolCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
    }
  | ((request: ChatRequest, index: number) => {
      text?: string;
      toolCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
    });

/** Scripted provider used by tests and `--provider scripted` sidecar files. */
export function createScriptedProvider(steps: ScriptStep[]): AgentTurnProvider {
  let index = 0;
  return async (request: ChatRequest): Promise<ChatResponse> => {
    const stepIndex = index;
    index += 1;
    const step = steps[Math.min(stepIndex, steps.length - 1)];
    const resolved = typeof step === "function" ? step(request, stepIndex) : step;
    return {
      text: resolved?.text ?? "",
      toolCalls: (resolved?.toolCalls ?? []).map((call, callIndex) => ({
        id: call.id ?? `call_${stepIndex}_${callIndex}`,
        name: call.name,
        args: call.args ?? {},
      })),
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    };
  };
}

let systemReady = false;
function ensureSystemReady(): void {
  if (systemReady) return;
  runSystemMigrations();
  systemReady = true;
}

function sanitizeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
}

async function seedFixture(userId: string, fixture: AgentEvalFixture): Promise<void> {
  await runWithUserDb(openUserDb(userId), async () => {
    const db = await getDb();
    db.delete(schema.agentActions).run();
    db.delete(schema.agentMessages).run();
    db.delete(schema.agentUsage).run();
    db.delete(schema.transactions).run();
    db.delete(schema.tasks).run();
    db.delete(schema.trackerLogs).run();
    db.delete(schema.trackers).run();
    db.delete(schema.workoutSets).run();
    db.delete(schema.workouts).run();
    db.delete(schema.exercises).run();
    db.delete(schema.finCategories).run();
    db.delete(schema.finAccounts).run();
    db.delete(schema.settings).where(eq(schema.settings.key, "agent.auto_apply_enabled")).run();

    db.insert(schema.settings)
      .values({ key: "timezone", value: fixture.timezone })
      .onConflictDoUpdate({
        target: schema.settings.key,
        set: { value: fixture.timezone, updatedAt: new Date() },
      })
      .run();

    fixture.categories.forEach((category, index) => {
      db.insert(schema.finCategories)
        .values({
          name: category.name,
          type: category.type,
          icon: "circle",
          color: "gray",
          sortOrder: index + 1,
          active: true,
        })
        .run();
    });

    fixture.habits.forEach((habit, index) => {
      db.insert(schema.trackers)
        .values({
          name: habit.name,
          icon: "activity",
          kind: habit.kind,
          unit: habit.unit ?? "",
          targetValue: habit.targetValue ?? null,
          targetPeriod: habit.targetPeriod ?? "day",
          sortOrder: index + 1,
          active: true,
        })
        .run();
    });

    for (const exercise of fixture.exercises) {
      db.insert(schema.exercises)
        .values({
          name: exercise.name,
          muscleGroup: exercise.muscleGroup,
          stat: exercise.stat,
        })
        .run();
    }

    for (const task of fixture.openTasks) {
      await createTask({ title: task.title, status: "todo", dueDate: task.dueDate ?? null });
    }

    const accounts = [];
    for (const account of fixture.accounts) {
      accounts.push(
        await createAccount({
          name: account.name,
          type: account.type,
          institution: account.institution ?? null,
          openingBalancePaise: 0,
          openingDate: "2026-01-01",
          color: "gray",
          note: null,
        }),
      );
    }

    const categoryRows = db.select().from(schema.finCategories).all();
    for (const expense of fixture.recentExpenses) {
      const category = categoryRows.find(
        (row) => row.name === expense.category && row.type === "expense",
      );
      const account = accounts[0];
      if (!category || !account) continue;
      await createTransaction({
        date: addDays(fixture.today, -expense.daysAgo),
        amountPaise: Math.round(expense.amountRupees * 100),
        type: "expense",
        categoryId: category.id,
        account: account.name,
        accountId: account.id,
        pocketId: null,
        note: expense.description,
      });
    }
  });
}

export type ScenarioRunOptions = {
  model: ModelConfig;
  /** Null/undefined uses the real provider adapter configured in the temp DB. */
  provider?: AgentTurnProvider | null;
  runIndex?: number;
};

export async function runScenario(
  scenario: AgentEvalScenario,
  options: ScenarioRunOptions,
): Promise<RunRecord> {
  ensureSystemReady();
  const fixture = FIXTURES[scenario.seed];
  if (!fixture) throw new Error(`Unknown fixture "${scenario.seed}"`);
  const runIndex = options.runIndex ?? 0;
  const userId = `eval_${sanitizeId(scenario.id)}_${runIndex}_${crypto.randomBytes(4).toString("hex")}`;
  const usersDir = process.env.USERS_DIR?.trim();
  if (!usersDir) throw new Error("Set USERS_DIR to a temporary folder before running evals.");
  const dbPath = path.join(usersDir, `${userId}.db`);

  systemDb
    .insert(systemSchema.users)
    .values({
      id: userId,
      email: `${userId}@eval.local`,
      dbPath,
      role: "member",
      status: "active",
    })
    .run();

  try {
    await seedFixture(userId, fixture);
    return await runWithUserDb(openUserDb(userId), async () => {
      await saveAgentModelSettings({
        provider: options.model.provider,
        model: options.model.model,
        baseUrl: options.model.baseUrl,
        dailyCap: 1000,
        enabled: true,
        apiKey: options.model.apiKey,
      });

      const conversationId = `eval-${sanitizeId(scenario.id)}-${runIndex}`;
      const baseNow = fixtureNow(fixture);
      const asks: AskRecord[] = [];
      const assistantTexts: string[] = [];
      const errors: string[] = [];
      const transcripts: TranscriptTurn[] = [];
      const actionIdsByTurn: string[][] = [];
      let latencyMs = 0;
      let lastAsked = false;

      for (let turnIndex = 0; turnIndex < scenario.turns.length; turnIndex += 1) {
        const turn = scenario.turns[turnIndex];
        if (turn.ifAsked && !lastAsked) continue;
        const turnNow = new Date(baseNow.getTime() + turnIndex * 2000);
        const startedAt = Date.now();
        const result = await runAgentTurn({
          userText: turn.text,
          conversationId,
          now: turnNow,
          userId,
          ...(options.provider ? { provider: options.provider } : {}),
        });
        latencyMs += Date.now() - startedAt;
        if (!result.ok) {
          errors.push(`${result.code}: ${result.error}`);
          transcripts.push({
            user: turn.text,
            assistant: result.error,
            asks: [],
            proposals: [],
          });
          lastAsked = false;
          break;
        }
        for (const ask of result.asks) {
          asks.push({
            question: ask.question,
            ...(ask.options.length > 0 ? { options: ask.options } : {}),
            ...(ask.field ? { field: ask.field } : {}),
          });
        }
        assistantTexts.push(result.text);
        actionIdsByTurn.push(result.proposalIds);
        transcripts.push({
          user: turn.text,
          assistant: result.text,
          asks: result.asks.map((ask) => ({
            question: ask.question,
            ...(ask.options.length > 0 ? { options: ask.options } : {}),
            ...(ask.field ? { field: ask.field } : {}),
          })),
          proposals: [],
        });
        lastAsked = result.asks.length > 0;
      }

      const db = await getDb();
      const actionRows = db.select().from(schema.agentActions).all();
      const proposals: ProposalRecord[] = [];
      const toolLabel = new Map<string, string>();
      for (const row of actionRows) {
        const tool = getTool(row.tool);
        const isProposal = row.source === "chat" && tool && !tool.chatOnly && tool.risk !== "read";
        if (!isProposal) continue;
        const input = (row.inputJson ?? {}) as Record<string, unknown>;
        proposals.push({ tool: row.tool, input });
        toolLabel.set(row.id, `${row.tool} ${JSON.stringify(input)}`);
      }
      actionIdsByTurn.forEach((ids, index) => {
        const transcript = transcripts[index];
        if (!transcript) return;
        transcript.proposals = ids
          .map((id) => toolLabel.get(id))
          .filter((label): label is string => Boolean(label));
      });

      const usageRows = db.select().from(schema.agentUsage).all();
      const modelCalls = usageRows.reduce((sum, row) => sum + row.calls, 0);

      const evaluation = evaluateExpectations(scenario.expect, {
        proposals,
        asks,
        assistantTexts,
        errors,
      });

      return {
        scenarioId: scenario.id,
        tags: scenario.tags,
        holdout: scenario.holdout,
        passed: evaluation.passed,
        flags: evaluation.flags,
        mustAskExpected: scenario.expect.mustAsk,
        nonAmbiguous:
          scenario.expect.mustAsk !== true &&
          (scenario.expect.mustAsk === false || scenario.expect.proposals !== undefined),
        modelCalls,
        latencyMs,
        failures: evaluation.failures,
        transcripts,
      };
    });
  } finally {
    closeUserDb(userId);
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore cleanup failures
      }
    }
    try {
      systemDb.delete(systemSchema.users).where(eq(systemSchema.users.id, userId)).run();
    } catch {
      // ignore cleanup failures
    }
  }
}

export function scenarioFixture(scenario: AgentEvalScenario): AgentEvalFixture {
  const fixture = FIXTURES[scenario.seed];
  if (!fixture) throw new Error(`Unknown fixture "${scenario.seed}"`);
  return fixture;
}
