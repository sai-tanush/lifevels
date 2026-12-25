export type ValidationIssueLike = {
  code?: string;
  message: string;
  path?: ReadonlyArray<PropertyKey>;
  origin?: string;
  maximum?: number | bigint;
  minimum?: number | bigint;
};

export type ValidationErrorLike = { issues: ReadonlyArray<ValidationIssueLike> };

export type ValidationMessageOptions = {
  /** Override or add field labels keyed by the path segment. */
  labels?: Record<string, string>;
  /** Message used when there are no issues to report. */
  fallback?: string;
};

const DEFAULT_LABELS: Record<string, string> = {
  name: "Name",
  title: "Title",
  text: "Text",
  note: "Note",
  description: "Description",
  pattern: "Pattern",
  amountPaise: "Amount",
  limitPaise: "Limit",
  targetPaise: "Target",
  openingBalancePaise: "Opening balance",
  openingPaise: "Opening balance",
  valuePaise: "Value",
  categoryName: "Category",
};

const DEFAULT_ZOD_MESSAGE =
  /^(?:too (?:big|small)|invalid (?:input|option|string|email|url|date|union|key|value|format)|unrecognized key)/i;

function formatLimit(value: number | bigint | undefined): string {
  return value == null ? "" : String(value);
}

function labelForPath(
  path: ReadonlyArray<PropertyKey> | undefined,
  labels: Record<string, string> | undefined,
): string | undefined {
  if (!path) return undefined;
  for (let index = path.length - 1; index >= 0; index -= 1) {
    const segment = path[index];
    if (typeof segment !== "string") continue;
    const label = labels?.[segment] ?? DEFAULT_LABELS[segment];
    if (label) return label;
  }
  return undefined;
}

function sentenceForIssue(issue: ValidationIssueLike): string {
  const code = issue.code;
  if (code === "too_big") {
    if (issue.origin === "string") {
      return `Keep it under ${formatLimit(issue.maximum)} characters.`;
    }
    if (issue.origin === "number" || issue.origin === "bigint") {
      return "That number is too large.";
    }
    if (issue.origin === "array" || issue.origin === "set") {
      return `Keep it under ${formatLimit(issue.maximum)} items.`;
    }
    return "That value is too large.";
  }
  if (code === "too_small") {
    if (issue.origin === "string") {
      return `Use at least ${formatLimit(issue.minimum)} characters.`;
    }
    if (issue.origin === "number" || issue.origin === "bigint") {
      return "That number is too small.";
    }
    if (issue.origin === "array" || issue.origin === "set") {
      return `Add at least ${formatLimit(issue.minimum)} items.`;
    }
    return "That value is too small.";
  }
  return "That doesn't look right.";
}

export function friendlyIssueMessage(
  issue: ValidationIssueLike,
  options: Omit<ValidationMessageOptions, "fallback"> = {},
): string {
  const message = issue.message?.trim() ?? "";
  if (message && !DEFAULT_ZOD_MESSAGE.test(message)) return message;
  const sentence = sentenceForIssue(issue);
  const label = labelForPath(issue.path, options.labels);
  return label ? `${label}: ${sentence}` : sentence;
}

/** Turn the first Zod issue into a plain-language sentence, keeping custom messages. */
export function friendlyValidationMessage(
  error: ValidationErrorLike,
  options: ValidationMessageOptions = {},
): string {
  const issue = error.issues?.[0];
  if (!issue) return options.fallback ?? "Check the form and try again.";
  return friendlyIssueMessage(issue, { labels: options.labels });
}
