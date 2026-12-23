import { wrapUntrustedData } from "./data-block";

export type AnswerAsk = {
  question: string;
  options?: string[];
  field?: string;
};

export type AskAnswerResult =
  | { kind: "cancel" }
  | { kind: "matched"; value: string; ask: AnswerAsk }
  | { kind: "text"; value: string; ask: AnswerAsk }
  | { kind: "unclear"; ask: AnswerAsk };

export type ResolvedAnswerResult = Extract<AskAnswerResult, { kind: "matched" | "text" }>;

export type PendingAnswerResolution = {
  kind: "cancel" | "resolved";
  answers: Array<{ ask: AnswerAsk; result: ResolvedAnswerResult }>;
};

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/g, "")
    .trim();
}

/** A short non-answer that cancels the pending question without a proposal. */
export function isCancelAnswer(value: string): boolean {
  const text = normalize(value);
  return (
    /^(?:never\s*mind|nevermind|cancel(?: that| it)?|forget (?:it|that)|leave it|stop|chhodo|rehne do|nahi chahiye|no need)$/.test(
      text,
    ) || /^never\s*mind\b/.test(text)
  );
}

function optionAliases(option: string): string[] {
  const full = normalize(option);
  const aliases = [full];
  const annotated = full.match(/^(.*?)\s*\(([^)]+)\)$/);
  if (annotated) {
    if (annotated[1].trim()) aliases.push(annotated[1].trim());
    if (annotated[2].trim()) aliases.push(annotated[2].trim());
  }
  return aliases.filter(Boolean);
}

const ORDINAL_WORDS: Array<{ index: number; words: string[] }> = [
  {
    index: 0,
    words: [
      "first",
      "first one",
      "the first one",
      "the first",
      "1st",
      "option 1",
      "pehla",
      "pehla wala",
      "pehli wala",
      "pehle wala",
      "pahla",
      "pahla wala",
      "पहला",
      "पहला वाला",
      "पहली वाला",
      "पहले वाला",
    ],
  },
  {
    index: 1,
    words: [
      "second",
      "second one",
      "the second one",
      "the second",
      "2nd",
      "option 2",
      "doosra",
      "doosra wala",
      "dusra",
      "dusra wala",
      "doosri wala",
      "दूसरा",
      "दूसरा वाला",
      "दूसरी वाला",
    ],
  },
  {
    index: 2,
    words: [
      "third",
      "third one",
      "the third one",
      "the third",
      "3rd",
      "option 3",
      "teesra",
      "teesra wala",
      "tisra",
      "तीसरा",
      "तीसरा वाला",
    ],
  },
  {
    index: 3,
    words: [
      "fourth",
      "fourth one",
      "the fourth one",
      "the fourth",
      "4th",
      "option 4",
      "chautha",
      "chautha wala",
      "चौथा",
      "चौथा वाला",
    ],
  },
  {
    index: 4,
    words: ["fifth", "fifth one", "the fifth one", "5th", "option 5", "panchwa", "पांचवां"],
  },
];

function ordinalIndex(answer: string, optionCount: number): number | null {
  const text = normalize(answer);
  const numeric = text.match(/^(?:(?:option|number|#)\s*)?(\d{1,2})(?:st|nd|rd|th)?$/);
  if (numeric) {
    const value = Number(numeric[1]);
    if (value >= 1 && value <= optionCount) return value - 1;
    return null;
  }
  for (const entry of ORDINAL_WORDS) {
    if (entry.words.includes(text)) {
      return entry.index < optionCount ? entry.index : null;
    }
  }
  if (
    ["last", "last one", "the last one", "aakhri", "aakhri wala", "आखिरी", "आखिरी वाला"].includes(
      text,
    )
  ) {
    return optionCount - 1;
  }
  return null;
}

function matchOptionPartial(answer: string, options: string[]): string | null {
  const text = normalize(answer).replace(/^(?:the|option|number)\s+/, "");
  if (text.length < 2) return null;
  const matches = options.filter((option) =>
    optionAliases(option).some(
      (alias) => alias === text || alias.startsWith(text) || alias.includes(text),
    ),
  );
  return matches.length === 1 ? matches[0] : null;
}

function sameAsBefore(previousUserTexts: readonly string[], options: string[]): string | null {
  for (const text of [...previousUserTexts].reverse()) {
    if (isCancelAnswer(text) || !text.trim()) continue;
    const index = ordinalIndex(text, options.length);
    if (index !== null) return options[index];
    const normalized = normalize(text);
    const exact = options.find((option) => optionAliases(option).includes(normalized));
    if (exact) return exact;
    const partial = matchOptionPartial(text, options);
    if (partial) return partial;
  }
  return null;
}

function isSameAsBefore(answer: string): boolean {
  const text = normalize(answer);
  return [
    "same as before",
    "same as earlier",
    "same as last time",
    "same one",
    "same",
    "wahi",
    "वही",
  ].includes(text);
}

/** Resolves one user answer against one ask's options (or keeps free text for a free-form ask). */
export function resolveAskAnswer(
  answerText: string,
  ask: AnswerAsk,
  previousUserTexts: readonly string[] = [],
): AskAnswerResult {
  if (isCancelAnswer(answerText)) return { kind: "cancel" };
  const options = ask.options ?? [];
  const raw = answerText.trim();
  if (options.length >= 2) {
    if (isSameAsBefore(raw)) {
      const previous = sameAsBefore(previousUserTexts, options);
      return previous
        ? { kind: "matched", value: previous, ask }
        : { kind: "unclear", ask };
    }
    const index = ordinalIndex(raw, options.length);
    if (index !== null) return { kind: "matched", value: options[index], ask };
    const normalized = normalize(raw);
    const exact = options.find((option) => optionAliases(option).includes(normalized));
    if (exact) return { kind: "matched", value: exact, ask };
    const partial = matchOptionPartial(raw, options);
    if (partial) return { kind: "matched", value: partial, ask };
    return { kind: "unclear", ask };
  }
  if (!raw) return { kind: "unclear", ask };
  return { kind: "text", value: raw, ask };
}

/** Resolves a user answer against all asks from the pending assistant message. */
export function resolvePendingAnswer(
  answerText: string,
  asks: readonly AnswerAsk[],
  previousUserTexts: readonly string[] = [],
): PendingAnswerResolution {
  if (isCancelAnswer(answerText)) return { kind: "cancel", answers: [] };
  const answers: PendingAnswerResolution["answers"] = [];
  for (const ask of asks) {
    const result = resolveAskAnswer(answerText, ask, previousUserTexts);
    if (result.kind === "cancel") return { kind: "cancel", answers: [] };
    if (result.kind === "matched" || result.kind === "text") {
      answers.push({ ask, result });
    }
  }
  return { kind: "resolved", answers };
}

export function resolvedAnswerText(resolution: PendingAnswerResolution, rawAnswer: string): string {
  if (resolution.kind === "cancel") return "";
  const values = resolution.answers.map((entry) => entry.result.value.trim()).filter(Boolean);
  return values.length > 0 ? [...new Set(values)].join("; ") : rawAnswer.trim();
}

export function pendingAnswerBlock(input: {
  request: string;
  missing: readonly string[];
  asks: readonly AnswerAsk[];
  rawAnswer: string;
  resolution: PendingAnswerResolution;
}): string {
  const resolved =
    input.resolution.kind === "resolved"
      ? input.resolution.answers.map((entry) => ({
          question: entry.ask.question,
          field: entry.ask.field ?? null,
          answer: entry.result.value,
          matchedOption: entry.result.kind === "matched",
        }))
      : [];
  return [
    "The user is answering your pending ask_user question. Bind the answer to the pending request and use it.",
    wrapUntrustedData("pending question and answer", {
      pendingRequest: input.request,
      missing: input.missing,
      question: input.asks[0]?.question ?? "",
      options: input.asks[0]?.options ?? [],
      userAnswer: input.rawAnswer,
      resolvedAnswers: resolved,
    }),
    "Use the pending request's slots plus the resolved answer to create or update the matching proposal now. If the answer is still unclear, call ask_user again with ONE short question; never end with a prose question.",
  ].join("\n");
}
