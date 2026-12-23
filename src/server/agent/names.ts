import { AmbiguousError, ToolError, type AmbiguousCandidate } from "./errors";

export type NamedItem = { id: string; label: string; extra?: string };

export type MatchResult<T> =
  | { kind: "one"; item: T }
  | { kind: "ambiguous"; field: string; query: string; candidates: AmbiguousCandidate[] }
  | { kind: "none" };

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

function closeNames(items: NamedItem[], query: string, limit = 5): string[] {
  const q = normalize(query);
  return items
    .map((item) => {
      const name = normalize(item.label);
      const contains = name.includes(q) || q.includes(name);
      const distance = levenshtein(name, q);
      const tokens = q.split(" ").filter((token) => token.length > 2);
      const tokenHit = tokens.some((token) => name.includes(token));
      const score = contains ? 0 : tokenHit ? 1 : distance <= Math.max(2, Math.floor(q.length / 3)) ? 2 : 9;
      return { label: item.label, score };
    })
    .filter((entry) => entry.score < 9)
    .sort((a, b) => a.score - b.score || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((entry) => entry.label);
}

const TASK_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "call",
  "for",
  "my",
  "of",
  "on",
  "the",
  "to",
  "with",
]);

function fuzzyCandidates<T>(
  items: T[],
  query: string,
  options: {
    getName: (item: T) => string;
    getId: (item: T) => string;
    getLabel?: (item: T) => string;
  },
): Array<{ id: string; label: string }> {
  const queryTokens = normalize(query)
    .split(" ")
    .filter((token) => token.length >= 3 && !TASK_STOPWORDS.has(token));
  if (queryTokens.length === 0) return [];
  const matches: Array<{ id: string; label: string }> = [];
  for (const item of items) {
    const nameTokens = normalize(options.getName(item))
      .split(" ")
      .filter((token) => token.length >= 3 && !TASK_STOPWORDS.has(token));
    if (nameTokens.length === 0) continue;
    const allMatch = queryTokens.every((queryToken) =>
      nameTokens.some((nameToken) => {
        if (nameToken.includes(queryToken) || queryToken.includes(nameToken)) return true;
        const limit = queryToken.length <= 4 ? 1 : 2;
        return levenshtein(nameToken, queryToken) <= limit;
      }),
    );
    if (allMatch) {
      matches.push({
        id: options.getId(item),
        label: options.getLabel?.(item) ?? options.getName(item),
      });
    }
  }
  return matches;
}

/**
 * Resolves a human name (account, category, habit, task, exercise) to one row.
 * Exact case-insensitive matches win, then a single substring match, then (when
 * `allowFuzzy` is on) a single small-typo token match. More than one match is
 * reported as ambiguous with candidates; nothing is guessed.
 */
export function matchByName<T>(
  items: T[],
  query: string,
  options: {
    field: string;
    getName: (item: T) => string;
    getId: (item: T) => string;
    getLabel?: (item: T) => string;
    allowSubstring?: boolean;
    allowFuzzy?: boolean;
  },
): MatchResult<T> {
  const q = normalize(query);
  if (!q) throw new ToolError(`Enter a ${options.field} name.`);
  const labelled: NamedItem[] = items.map((item) => ({
    id: options.getId(item),
    label: options.getLabel ? options.getLabel(item) : options.getName(item),
  }));
  const nameOf = new Map(items.map((item) => [options.getId(item), normalize(options.getName(item))]));

  const exact = items.filter((item) => nameOf.get(options.getId(item)) === q);
  if (exact.length === 1) return { kind: "one", item: exact[0] };
  if (exact.length > 1) {
    return {
      kind: "ambiguous",
      field: options.field,
      query,
      candidates: exact.map((item) => ({ id: options.getId(item), label: options.getLabel?.(item) ?? options.getName(item) })),
    };
  }

  if (options.allowSubstring !== false) {
    const partial = items.filter((item) => {
      const name = nameOf.get(options.getId(item)) ?? "";
      return name.includes(q) || q.includes(name);
    });
    if (partial.length === 1) return { kind: "one", item: partial[0] };
    if (partial.length > 1) {
      return {
        kind: "ambiguous",
        field: options.field,
        query,
        candidates: partial
          .slice()
          .sort((a, b) => options.getName(a).localeCompare(options.getName(b)))
          .map((item) => ({
            id: options.getId(item),
            label: options.getLabel?.(item) ?? options.getName(item),
          })),
      };
    }
  }

  if (options.allowFuzzy) {
    const fuzzy = fuzzyCandidates(items, query, options);
    if (fuzzy.length === 1) {
      const match = items.find((item) => options.getId(item) === fuzzy[0].id);
      if (match !== undefined) return { kind: "one", item: match };
    }
    if (fuzzy.length > 1) {
      return {
        kind: "ambiguous",
        field: options.field,
        query,
        candidates: fuzzy.sort((a, b) => a.label.localeCompare(b.label)),
      };
    }
  }

  const close = closeNames(labelled, query);
  if (close.length > 0) {
    throw new ToolError(
      `No ${options.field} matches "${query.trim()}". Close matches: ${close.join(", ")}. Call ask_user to ask the user which one they meant.`,
    );
  }
  throw new ToolError(
    `No ${options.field} matches "${query.trim()}". Call ask_user to ask the user which one they meant.`,
  );
}

export function resolveNamed<T>(
  items: T[],
  query: string,
  options: Parameters<typeof matchByName<T>>[2],
): T {
  const result = matchByName(items, query, options);
  if (result.kind === "ambiguous") {
    throw new AmbiguousError(result.field, result.query, result.candidates);
  }
  if (result.kind === "none") {
    throw new ToolError(
    `No ${options.field} matches "${query.trim()}". Call ask_user to ask the user which one they meant.`,
  );
  }
  return result.item;
}
