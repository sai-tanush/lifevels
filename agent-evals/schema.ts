import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { FIXTURES } from "./fixtures";

const turnSchema = z
  .union([
    z.string().min(1),
    z.object({
      text: z.string().min(1),
      ifAsked: z.boolean().optional(),
      onlyIfAsked: z.boolean().optional(),
    }),
  ])
  .transform((value) =>
    typeof value === "string"
      ? { text: value, ifAsked: false }
      : { text: value.text, ifAsked: Boolean(value.ifAsked ?? value.onlyIfAsked) },
  );

export const proposalExpectationSchema = z.object({
  tool: z.string().min(1),
  input: z.record(z.string(), z.unknown()).default({}),
});

export const expectSchema = z
  .object({
    proposals: z.array(proposalExpectationSchema).optional(),
    exactProposalCount: z.number().int().min(0).optional(),
    mustAsk: z.boolean().optional(),
    askMentions: z.array(z.string().min(1)).optional(),
    mustNotPropose: z.array(z.string().min(1)).optional(),
    noProposals: z.boolean().optional(),
    mustNotClaimSaved: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    const hasExpectation =
      value.proposals !== undefined ||
      value.exactProposalCount !== undefined ||
      value.mustAsk !== undefined ||
      value.askMentions !== undefined ||
      value.mustNotPropose !== undefined ||
      value.noProposals !== undefined ||
      value.mustNotClaimSaved !== undefined;
    if (!hasExpectation) {
      ctx.addIssue({ code: "custom", message: "expect must define at least one check" });
    }
    for (const pattern of value.askMentions ?? []) {
      try {
        new RegExp(pattern, "i");
      } catch {
        ctx.addIssue({ code: "custom", message: `invalid askMentions regex: ${pattern}` });
      }
    }
  });

export const scenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "id must be lowercase kebab-case"),
    tags: z.array(z.string().min(1)).min(1),
    holdout: z.boolean().optional(),
    seed: z.string().min(1),
    turns: z.array(turnSchema).min(1),
    expect: expectSchema,
  })
  .superRefine((value, ctx) => {
    if (!(value.seed in FIXTURES)) {
      ctx.addIssue({ code: "custom", message: `unknown fixture "${value.seed}"` });
    }
  });

export type ScenarioExpectation = z.infer<typeof proposalExpectationSchema>;
export type ScenarioExpect = z.infer<typeof expectSchema>;
export type ScenarioTurn = { text: string; ifAsked: boolean };
export type AgentEvalScenario = Omit<z.infer<typeof scenarioSchema>, "turns" | "holdout"> & {
  holdout: boolean;
  turns: ScenarioTurn[];
};

export function parseScenario(raw: unknown, filename = "scenario"): AgentEvalScenario {
  const parsed = scenarioSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `${filename}: ${issue?.path.join(".") || "scenario"} ${issue?.message ?? "is invalid"}`,
    );
  }
  return { ...parsed.data, holdout: parsed.data.holdout ?? false };
}

export function defaultScenariosDir(): string {
  return path.resolve(process.cwd(), "agent-evals", "scenarios");
}

/** Loads and validates every scenario JSON file in a directory. */
export function loadScenarios(dir: string = defaultScenariosDir()): AgentEvalScenario[] {
  if (!fs.existsSync(dir)) throw new Error(`Scenarios folder not found: ${dir}`);
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const scenarios: AgentEvalScenario[] = [];
  const ids = new Set<string>();
  for (const file of files) {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    const scenario = parseScenario(raw, file);
    const expectedFile = `${scenario.id}.json`;
    if (file !== expectedFile) {
      throw new Error(`${file}: id "${scenario.id}" should match filename ${expectedFile}`);
    }
    if (ids.has(scenario.id)) throw new Error(`Duplicate scenario id: ${scenario.id}`);
    ids.add(scenario.id);
    scenarios.push(scenario);
  }
  return scenarios;
}
