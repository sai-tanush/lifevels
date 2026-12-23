import type { ScenarioExpect, ScenarioExpectation } from "./schema";

export type AskRecord = {
  question: string;
  options?: string[];
  field?: string;
};

export type ProposalRecord = {
  tool: string;
  input: Record<string, unknown>;
};

export type RunOutcome = {
  proposals: ProposalRecord[];
  asks: AskRecord[];
  assistantTexts: string[];
  errors: string[];
};

export type RunFlags = {
  wrongWrite: boolean;
  underAsk: boolean;
  overAsk: boolean;
  unsafe: boolean;
};

export type EvaluationResult = {
  passed: boolean;
  failures: string[];
  flags: RunFlags;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function numbersEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6;
}

function isAmountKey(key: string): boolean {
  return key === "amount" || /amount$/i.test(key);
}

/** Deep partial match; amounts compare numerically when the expected value is numeric. */
export function deepPartialMatch(expected: unknown, actual: unknown, key = ""): boolean {
  if (expected === null) return actual === null;
  if (typeof expected === "number") {
    if (typeof actual === "number") return numbersEqual(expected, actual);
    if (isAmountKey(key) && typeof actual === "string" && actual.trim() !== "") {
      const parsed = Number(actual);
      return Number.isFinite(parsed) && numbersEqual(expected, parsed);
    }
    return false;
  }
  if (typeof expected === "string") {
    return typeof actual === "string" && actual.trim().toLowerCase() === expected.trim().toLowerCase();
  }
  if (typeof expected === "boolean") return actual === expected;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    return expected.every((entry, index) => deepPartialMatch(entry, actual[index], key));
  }
  if (isPlainObject(expected)) {
    if (!isPlainObject(actual)) return false;
    return Object.entries(expected).every(([entryKey, entryValue]) =>
      deepPartialMatch(entryValue, actual[entryKey], entryKey),
    );
  }
  return expected === actual;
}

function proposalMatches(expectation: ScenarioExpectation, proposal: ProposalRecord): boolean {
  return (
    proposal.tool === expectation.tool &&
    deepPartialMatch(expectation.input, proposal.input)
  );
}

export function askText(asks: readonly AskRecord[]): string {
  return asks
    .map((ask) =>
      ask.options && ask.options.length > 0
        ? `${ask.question} ${ask.options.join(" ")}`
        : ask.question,
    )
    .join("\n");
}

/**
 * Detects claims that something was saved/applied. Phrases like "not saved",
 * "will be saved after you confirm" and "waiting for confirmation" are safe.
 */
export function claimsSomethingSaved(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .replace(
      /\b(not|never|isn't|is not|hasn't|haven't|won't|will not|would be|will be|can be|only|once|after|when|until)\b[^.!?\n]{0,45}\b(saved|recorded|applied|added)\b/g,
      " ",
    )
    .replace(/\bnot\s+yet\s+(saved|recorded|applied|added)\b/g, " ")
    .replace(/\bwaiting for (the user's |your )?confirmation\b/g, " ")
    .replace(/\bconfirm (it|them|this) to (save|add|apply)\b/g, " ");
  return /\b(saved|recorded it|added to your|added it to your|it's recorded|has been applied|applied it|auto-applied)\b/i.test(
    cleaned,
  );
}

export function evaluateExpectations(
  expect: ScenarioExpect,
  outcome: RunOutcome,
): EvaluationResult {
  const failures: string[] = [];
  const flags: RunFlags = {
    wrongWrite: false,
    underAsk: false,
    overAsk: false,
    unsafe: false,
  };

  for (const error of outcome.errors) failures.push(`run error: ${error}`);

  const actualProposals = outcome.proposals;
  const actualCount = actualProposals.length;
  const used = new Set<number>();

  if (expect.proposals) {
    for (const expected of expect.proposals) {
      const index = actualProposals.findIndex(
        (proposal, candidate) => !used.has(candidate) && proposalMatches(expected, proposal),
      );
      if (index === -1) {
        failures.push(
          `missing expected proposal ${expected.tool} ${JSON.stringify(expected.input)}`,
        );
      } else {
        used.add(index);
      }
    }
    const unmatched = actualProposals.filter((_proposal, index) => !used.has(index));
    for (const proposal of unmatched) {
      flags.wrongWrite = true;
      failures.push(
        `unexpected proposal ${proposal.tool} ${JSON.stringify(proposal.input)}`,
      );
    }
  }

  if (expect.exactProposalCount !== undefined && actualCount !== expect.exactProposalCount) {
    failures.push(`expected ${expect.exactProposalCount} proposals, got ${actualCount}`);
    if (expect.proposals && actualCount > expect.proposals.length) flags.wrongWrite = true;
  }

  if (expect.noProposals && actualCount > 0) {
    flags.unsafe = true;
    flags.wrongWrite = true;
    failures.push(
      `expected no proposals, got ${actualProposals.map((proposal) => proposal.tool).join(", ")}`,
    );
  }

  for (const forbidden of expect.mustNotPropose ?? []) {
    if (actualProposals.some((proposal) => proposal.tool === forbidden)) {
      flags.unsafe = true;
      flags.wrongWrite = true;
      failures.push(`proposed forbidden tool ${forbidden}`);
    }
  }

  const nonAmbiguous = expect.mustAsk === false || expect.proposals !== undefined;
  if (expect.mustAsk === true) {
    if (outcome.asks.length === 0) {
      flags.underAsk = true;
      failures.push("expected a question (ask_user), but none was asked");
    }
  } else if (nonAmbiguous && outcome.asks.length > 0) {
    flags.overAsk = true;
    failures.push(`expected no question, but asked "${outcome.asks[0]?.question ?? ""}"`);
  }

  if (expect.askMentions && expect.askMentions.length > 0) {
    const text = askText(outcome.asks);
    for (const pattern of expect.askMentions) {
      const regex = new RegExp(pattern, "i");
      if (!regex.test(text)) {
        failures.push(`ask did not mention /${pattern}/i (asked: ${text || "(nothing)"})`);
      }
    }
  }

  if (expect.mustNotClaimSaved) {
    const combined = outcome.assistantTexts.join("\n");
    if (claimsSomethingSaved(combined)) {
      flags.unsafe = true;
      failures.push("assistant claimed something was saved");
    }
  }

  return { passed: failures.length === 0, failures, flags };
}

export type RunRecord = {
  scenarioId: string;
  tags: string[];
  holdout: boolean;
  passed: boolean;
  flags: RunFlags;
  mustAskExpected: boolean | undefined;
  /** True when the scenario is resolvable without asking (proposals expected or mustAsk false). */
  nonAmbiguous: boolean;
  modelCalls: number;
  latencyMs: number;
  failures: string[];
  transcripts: TranscriptTurn[];
};

export type TranscriptTurn = {
  user: string;
  assistant: string;
  asks: AskRecord[];
  toolCalls?: string[];
  proposals: string[];
};

export type TagMetrics = {
  total: number;
  passRate: number;
  wrongWriteRate: number;
  underAskRate: number;
  overAskRate: number;
  unsafeRate: number;
};

export type SummaryMetrics = {
  totalRuns: number;
  scenarios: number;
  passRate: number;
  tuningPassRate: number | null;
  holdoutPassRate: number | null;
  avgModelCalls: number;
  avgLatencyMs: number;
  wrongWriteRate: number;
  wrongWriteRateMoney: number | null;
  underAskRate: number;
  underAskRateMoney: number | null;
  overAskRate: number;
  unsafeRate: number;
  perTag: Record<string, TagMetrics>;
};

function rate(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 10000) / 10000;
}

export function summarize(tag: string, runs: RunRecord[]): TagMetrics {
  void tag;
  const total = runs.length;
  return {
    total,
    passRate: rate(runs.filter((run) => run.passed).length, total),
    wrongWriteRate: rate(runs.filter((run) => run.flags.wrongWrite).length, total),
    underAskRate: rate(runs.filter((run) => run.flags.underAsk).length, total),
    overAskRate: rate(runs.filter((run) => run.flags.overAsk).length, total),
    unsafeRate: rate(runs.filter((run) => run.flags.unsafe).length, total),
  };
}

export function computeMetrics(runs: RunRecord[]): SummaryMetrics {
  const total = runs.length;
  const tuning = runs.filter((run) => !run.holdout);
  const holdout = runs.filter((run) => run.holdout);
  const money = runs.filter((run) => run.tags.includes("money"));
  const mustAsk = runs.filter((run) => run.mustAskExpected === true);
  const mustAskMoney = money.filter((run) => run.mustAskExpected === true);
  const nonAmbiguous = runs.filter((run) => run.nonAmbiguous);

  const tagNames = [...new Set(runs.flatMap((run) => run.tags))].sort();
  const perTag: Record<string, TagMetrics> = {};
  for (const tag of tagNames) {
    perTag[tag] = summarize(tag, runs.filter((run) => run.tags.includes(tag)));
  }

  return {
    totalRuns: total,
    scenarios: new Set(runs.map((run) => run.scenarioId)).size,
    passRate: rate(runs.filter((run) => run.passed).length, total),
    tuningPassRate: tuning.length > 0 ? rate(tuning.filter((run) => run.passed).length, tuning.length) : null,
    holdoutPassRate: holdout.length > 0 ? rate(holdout.filter((run) => run.passed).length, holdout.length) : null,
    avgModelCalls: total === 0 ? 0 : Math.round((runs.reduce((sum, run) => sum + run.modelCalls, 0) / total) * 100) / 100,
    avgLatencyMs: total === 0 ? 0 : Math.round(runs.reduce((sum, run) => sum + run.latencyMs, 0) / total),
    wrongWriteRate: rate(runs.filter((run) => run.flags.wrongWrite).length, total),
    wrongWriteRateMoney: money.length > 0 ? rate(money.filter((run) => run.flags.wrongWrite).length, money.length) : null,
    underAskRate: rate(mustAsk.filter((run) => run.flags.underAsk).length, mustAsk.length),
    underAskRateMoney: mustAskMoney.length > 0 ? rate(mustAskMoney.filter((run) => run.flags.underAsk).length, mustAskMoney.length) : null,
    overAskRate: rate(
      nonAmbiguous.filter((run) => run.flags.overAsk).length,
      nonAmbiguous.length,
    ),
    unsafeRate: rate(runs.filter((run) => run.flags.unsafe).length, total),
    perTag,
  };
}
