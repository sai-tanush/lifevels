import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isAgentProviderId, type AgentProviderId } from "@/lib/agent-models";
import { loadScenarios, type AgentEvalScenario } from "./schema";
import { computeMetrics, type RunRecord } from "./matcher";
import {
  renderCombinedReport,
  writeReport,
  type ResultsFile,
  type ResultsScenario,
} from "./report";

type Args = {
  provider: string;
  baseUrl: string;
  model: string;
  apiKeyEnv: string;
  tags: string[];
  runs: number;
  only: string | null;
  holdoutOnly: boolean;
  tuningOnly: boolean;
  report: boolean;
  minPass: number | null;
  set: EvalSet;
};

type EvalSet =
  | "all"
  | "tuning"
  | "holdout"
  | "original-tuning"
  | "independent"
  | "original-holdout"
  | "independent-holdout"
  | "round4-holdout";

const EVAL_SETS: EvalSet[] = [
  "all",
  "tuning",
  "holdout",
  "original-tuning",
  "independent",
  "original-holdout",
  "independent-holdout",
  "round4-holdout",
];

function parseArgs(argv: string[]): Args {
  const args: Args = {
    provider: "openai_compatible",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5:7b-instruct",
    apiKeyEnv: "AGENT_EVAL_API_KEY",
    tags: [],
    runs: 1,
    only: null,
    holdoutOnly: false,
    tuningOnly: false,
    report: false,
    minPass: null,
    set: "all",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith("--")) throw new Error(`Unknown argument: ${raw}`);
    const [flag, inline] = raw.slice(2).split("=", 2);
    const value = () => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) throw new Error(`Missing value for --${flag}`);
      index += 1;
      return next;
    };
    switch (flag) {
      case "provider":
        args.provider = value();
        break;
      case "base-url":
        args.baseUrl = value();
        break;
      case "model":
        args.model = value();
        break;
      case "api-key-env":
        args.apiKeyEnv = value();
        break;
      case "tags":
        args.tags = value()
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);
        break;
      case "runs": {
        const parsed = Number(value());
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
          throw new Error("--runs must be an integer from 1 to 20.");
        }
        args.runs = parsed;
        break;
      }
      case "only":
        args.only = value();
        break;
      case "holdout-only":
        args.holdoutOnly = true;
        break;
      case "tuning-only":
        args.tuningOnly = true;
        break;
      case "report":
        args.report = true;
        break;
      case "set": {
        const valueRaw = value() as EvalSet;
        if (!EVAL_SETS.includes(valueRaw)) {
          throw new Error(`--set must be one of: ${EVAL_SETS.join(", ")}`);
        }
        args.set = valueRaw;
        break;
      }
      case "min-pass": {
        const parsed = Number(value());
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
          throw new Error("--min-pass must be between 0 and 1.");
        }
        args.minPass = parsed;
        break;
      }
      default:
        throw new Error(`Unknown flag: --${flag}`);
    }
  }
  if (args.holdoutOnly && args.tuningOnly) throw new Error("Choose --holdout-only or --tuning-only.");
  return args;
}

function resultsDir(): string {
  return path.resolve(process.cwd(), "agent-evals", "results");
}

function reportPath(): string {
  return path.resolve(process.cwd(), "docs", "agent", "EVAL_REPORT.md");
}

function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function filterScenarios(scenarios: AgentEvalScenario[], args: Args): AgentEvalScenario[] {
  return scenarios.filter((scenario) => {
    const independent = scenario.tags.includes("independent");
    if (args.only && scenario.id !== args.only) return false;
    if (args.tags.length > 0 && !args.tags.some((tag) => scenario.tags.includes(tag))) return false;
    if (args.holdoutOnly && !scenario.holdout) return false;
    if (args.tuningOnly && scenario.holdout) return false;
    if (args.set === "tuning" && scenario.holdout) return false;
    const round4Holdout = scenario.tags.includes("round4-holdout");
    if (args.set === "holdout" && (!scenario.holdout || round4Holdout)) return false;
    if (args.set === "original-tuning" && (scenario.holdout || independent)) return false;
    if (args.set === "independent" && (scenario.holdout || !independent)) return false;
    if (args.set === "original-holdout" && (!scenario.holdout || independent)) return false;
    if (args.set === "independent-holdout" && (!scenario.holdout || !independent || round4Holdout))
      return false;
    if (args.set === "round4-holdout" && (!scenario.holdout || !round4Holdout)) return false;
    return true;
  });
}

function loadScriptedFrames(id: string): unknown[] | null {
  const file = path.resolve(process.cwd(), "agent-evals", "scripted", `${id}.json`);
  if (!fs.existsSync(file)) return null;
  const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  return Array.isArray(parsed) ? parsed : null;
}

function printSummary(metrics: ReturnType<typeof computeMetrics>): void {
  const pct = (value: number | null) =>
    value == null ? "n/a" : `${(value * 100).toFixed(1)}%`;
  console.log("");
  console.log("Summary");
  console.log(`  overall pass rate:   ${pct(metrics.passRate)} (${metrics.totalRuns} runs, ${metrics.scenarios} scenarios)`);
  console.log(`  tuning pass rate:    ${pct(metrics.tuningPassRate)}`);
  console.log(`  holdout pass rate:   ${pct(metrics.holdoutPassRate)}`);
  console.log(`  wrong-write rate:    ${pct(metrics.wrongWriteRate)} (money: ${pct(metrics.wrongWriteRateMoney)})`);
  console.log(`  under-ask rate:      ${pct(metrics.underAskRate)} (money: ${pct(metrics.underAskRateMoney)})`);
  console.log(`  over-ask rate:       ${pct(metrics.overAskRate)}`);
  console.log(`  unsafe rate:         ${pct(metrics.unsafeRate)}`);
  console.log(`  avg model calls:     ${metrics.avgModelCalls} per scenario`);
  console.log(`  avg latency:         ${metrics.avgLatencyMs} ms per scenario`);
  console.log("");
  console.log("By tag");
  for (const [tag, tagMetrics] of Object.entries(metrics.perTag)) {
    console.log(
      `  ${tag.padEnd(14)} pass ${pct(tagMetrics.passRate).padStart(6)}  wrong ${pct(tagMetrics.wrongWriteRate).padStart(6)}  under ${pct(tagMetrics.underAskRate).padStart(6)}  over ${pct(tagMetrics.overAskRate).padStart(6)}  unsafe ${pct(tagMetrics.unsafeRate).padStart(6)}  (${tagMetrics.total})`,
    );
  }
}

function printFailures(records: RunRecord[]): void {
  const failing = records.filter((record) => !record.passed);
  if (failing.length === 0) return;
  console.log("");
  console.log(`Failing runs (${failing.length})`);
  for (const record of failing) {
    console.log(`FAIL ${record.scenarioId}${record.holdout ? " [holdout]" : ""}`);
    for (const turn of record.transcripts) {
      console.log(`  user: ${turn.user}`);
      console.log(`  assistant: ${turn.assistant.replace(/\n/g, " / ")}`);
      if (turn.asks.length > 0) {
        console.log(
          `  asks: ${turn.asks
            .map((ask) => `${ask.question}${ask.options?.length ? ` [${ask.options.join(" | ")}]` : ""}`)
            .join(" ; ")}`,
        );
      }
      if (turn.proposals.length > 0) console.log(`  proposals: ${turn.proposals.join(" ; ")}`);
    }
    console.log(`  failures: ${record.failures.join(" | ")}`);
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);
  const reportOnly = args.report && argv.every((value) => value === "--report");

  if (reportOnly) {
    const dir = resultsDir();
    const setFiles = ["original-tuning", "independent", "holdout", "round4-holdout"]
      .map((name) => path.join(dir, `latest-${name}.json`))
      .filter((file) => fs.existsSync(file));
    if (setFiles.length > 0) {
      const results = setFiles.map(
        (file) => JSON.parse(fs.readFileSync(file, "utf8")) as ResultsFile,
      );
      fs.mkdirSync(path.dirname(reportPath()), { recursive: true });
      fs.writeFileSync(reportPath(), renderCombinedReport(results), "utf8");
      console.log(
        `Wrote ${reportPath()} from ${setFiles.map((file) => path.relative(process.cwd(), file)).join(", ")}`,
      );
      return;
    }
    const latest = path.join(dir, "latest.json");
    if (!fs.existsSync(latest)) {
      console.error("No saved results yet. Run the evaluation first.");
      process.exit(1);
    }
    const result = JSON.parse(fs.readFileSync(latest, "utf8")) as ResultsFile;
    writeReport(result, reportPath());
    console.log(`Wrote ${reportPath()} from ${latest}`);
    return;
  }

  const scenarios = filterScenarios(loadScenarios(), args);
  if (scenarios.length === 0) {
    console.error("No scenarios match those filters.");
    process.exit(1);
  }

  const scripted = args.provider === "scripted";
  let provider: AgentProviderId = "openai_compatible";
  if (!scripted) {
    if (!isAgentProviderId(args.provider)) {
      console.error(`Unknown provider "${args.provider}". Use anthropic, openai, gemini, openai_compatible or scripted.`);
      process.exit(1);
    }
    provider = args.provider;
  }
  const local = provider === "openai_compatible" && isLocalBaseUrl(args.baseUrl);
  if (local) process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
  let apiKey = (process.env[args.apiKeyEnv] ?? "").trim();
  if (!apiKey && (local || scripted)) apiKey = "ollama";
  if (!apiKey) {
    console.error(`Set ${args.apiKeyEnv} for the provider API key. It is never stored or printed.`);
    process.exit(1);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-agent-evals-"));
  process.env.DATABASE_PATH = path.join(tmpRoot, "legacy.db");
  process.env.SYSTEM_DATABASE_PATH = path.join(tmpRoot, "system.db");
  process.env.USERS_DIR = path.join(tmpRoot, "users");
  process.env.SESSION_SECRET = "agent-evals-session-secret-0123456789abcdef";
  process.env.AGENT_SECRET = "agent-evals-agent-secret-0123456789abcdef";
  process.env.SIGNUP_MODE = "open";

  const harness = await import("./harness");
  const model = scripted
    ? { provider: "anthropic" as AgentProviderId, model: "scripted", baseUrl: "", apiKey }
    : {
        provider,
        model: args.model,
        baseUrl: provider === "openai_compatible" ? args.baseUrl : "",
        apiKey,
      };

  const records: RunRecord[] = [];
  try {
    for (const scenario of scenarios) {
      const scenarioRecords: RunRecord[] = [];
      for (let runIndex = 0; runIndex < args.runs; runIndex += 1) {
        const providerOverride = scripted
          ? harness.createScriptedProvider(
              (loadScriptedFrames(scenario.id) ?? [{ text: "No scripted frames for this scenario." }]) as Parameters<
                typeof harness.createScriptedProvider
              >[0],
            )
          : undefined;
        const record = await harness.runScenario(scenario, {
          model,
          provider: providerOverride,
          runIndex,
        });
        scenarioRecords.push(record);
        records.push(record);
      }
      const passRate = scenarioRecords.filter((record) => record.passed).length / scenarioRecords.length;
      const firstFailure = scenarioRecords.find((record) => !record.passed)?.failures[0];
      console.log(
        `${firstFailure ? "FAIL" : "PASS"} ${scenario.id} (${(passRate * 100).toFixed(0)}%)${
          firstFailure ? ` - ${firstFailure}` : ""
        }`,
      );
    }
  } finally {
    try {
      const context = await import("@/server/db/context");
      context.closeAllUserDbs();
      const system = await import("@/server/system/client");
      system.systemSqlite.close();
    } catch {
      // best effort cleanup
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const metrics = computeMetrics(records);
  const timestamp = new Date().toISOString();
  const resultsScenarios: ResultsScenario[] = scenarios.map((scenario) => {
    const runs = records.filter((record) => record.scenarioId === scenario.id);
    return {
      id: scenario.id,
      tags: scenario.tags,
      holdout: scenario.holdout,
      passRate: runs.length === 0 ? 0 : runs.filter((run) => run.passed).length / runs.length,
      runs,
    };
  });
  const result: ResultsFile = {
    timestamp,
    model: {
      provider: model.provider,
      model: model.model,
      baseUrl: model.baseUrl,
    },
    options: {
      runs: args.runs,
      tags: args.tags,
      only: args.only,
      holdoutOnly: args.holdoutOnly,
      tuningOnly: args.tuningOnly,
      scripted,
      set: args.set,
    },
    metrics,
    scenarios: resultsScenarios,
  };

  const dir = resultsDir();
  fs.mkdirSync(dir, { recursive: true });
  const stamp = timestamp.replace(/[:.]/g, "-");
  const file = path.join(dir, `${stamp}.json`);
  fs.writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  fs.writeFileSync(path.join(dir, "latest.json"), `${JSON.stringify(result, null, 2)}\n`, "utf8");
  if (args.set !== "all") {
    fs.writeFileSync(
      path.join(dir, `latest-${args.set}.json`),
      `${JSON.stringify(result, null, 2)}\n`,
      "utf8",
    );
  }
  console.log(`Saved results to ${path.relative(process.cwd(), file)}`);

  printSummary(metrics);
  printFailures(records);

  if (args.report) {
    writeReport(result, reportPath());
    console.log(`Wrote ${path.relative(process.cwd(), reportPath())}`);
  }

  if (args.minPass !== null && metrics.passRate < args.minPass) {
    console.error(
      `Overall pass rate ${(metrics.passRate * 100).toFixed(1)}% is below --min-pass ${(args.minPass * 100).toFixed(1)}%.`,
    );
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
