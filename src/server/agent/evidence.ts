import { CATEGORY_HINTS } from "./playbook";
import {
  amountsMentionedInText,
  hasAmbiguousMoneyAmount,
  textMentionsAmount,
} from "./normalize";

export { amountsMentionedInText, hasAmbiguousMoneyAmount, textMentionsAmount };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionsWord(text: string, word: string): boolean {
  return new RegExp(`\\b${escapeRegex(word)}\\b`, "i").test(text);
}

/** True when the user's message supports the chosen category name or a clear hint word. */
export function categoryEvidencedInText(text: string, categoryName: string): boolean {
  const category = categoryName.trim().toLowerCase();
  if (!category) return false;
  const lower = text.toLowerCase();
  if (category.includes("&") || category.includes("/")) {
    if (lower.includes(category)) return true;
  } else if (mentionsWord(lower, category)) {
    return true;
  }
  for (const [word, mapped] of Object.entries(CATEGORY_HINTS)) {
    if (mapped.toLowerCase() === category && mentionsWord(lower, word)) return true;
  }
  return false;
}

const EXPENSE_INTENT_RE =
  /\b(spent|paid|bought|purchased|kharch\w*|debited|charged|cost|gave|recharge[ds]?|booked|ordered|ate|drank|liya|liye|kharida|kharide|khareeda|khareede|traveled|travelled|expense)\b/i;
const INCOME_INTENT_RE =
  /\b(received|receive|got|salary|credited|earned|income|refund|cashback|mile|mila|aaya|aya|credit(?:ed)?|bonus|interest)\b/i;

/**
 * Narrows a multi-intent message to the clauses that belong to a money tool,
 * so a date/category in a task or workout clause cannot leak into an expense.
 */
export function moneyIntentText(toolName: string, text: string): string {
  const clauses = text
    .split(/(?:\s+(?:and|aur|also|then|phir|but|lekin)\s+)|[,;.](?=\s|$)/i)
    .map((clause) => clause.trim())
    .filter(Boolean);
  const cue = toolName === "add_income" ? INCOME_INTENT_RE : EXPENSE_INTENT_RE;
  const matching = clauses.filter((clause) => cue.test(clause));
  return matching.length > 0 ? matching.join(" ") : text;
}

export type RecentExpenseHint = { description: string; category: string };

export type CategoryChoice = {
  category: string | null;
  assumed: boolean;
};

const CATEGORY_STOPWORDS = new Set([
  "and",
  "are",
  "ate",
  "aaj",
  "aur",
  "the",
  "this",
  "that",
  "for",
  "from",
  "with",
  "paid",
  "spent",
  "gave",
  "got",
  "have",
  "has",
  "was",
  "were",
  "today",
  "yesterday",
  "tomorrow",
  "rupees",
  "rupee",
  "rs",
  "inr",
]);

function tokenSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3 && !CATEGORY_STOPWORDS.has(token)),
  );
}

/**
 * Picks the category for a chat expense/income when the user's words do not
 * make it certain: (1) hint map, (2) most similar recent description, (3) Other.
 * An explicit hint/name is not an assumption; fallbacks are marked assumed.
 */
export function chooseCategoryForText(
  text: string,
  availableCategories: readonly string[],
  recent: readonly RecentExpenseHint[],
  modelCategory?: string,
): CategoryChoice {
  const available = new Map<string, string>();
  for (const name of availableCategories) {
    const key = name.trim().toLowerCase();
    if (key) available.set(key, name);
  }
  if (available.size === 0) {
    const fallback = (modelCategory ?? "").trim() || null;
    return { category: fallback, assumed: false };
  }

  const lower = text.toLowerCase();
  const hits: Array<{ word: string; category: string }> = [];
  for (const [word, mapped] of Object.entries(CATEGORY_HINTS)) {
    const category = available.get(mapped.toLowerCase());
    if (category && mentionsWord(lower, word)) hits.push({ word, category });
  }
  for (const name of available.values()) {
    const lowerName = name.toLowerCase();
    const mentioned =
      lowerName.includes("&") || lowerName.includes("/")
        ? lower.includes(lowerName)
        : mentionsWord(lower, lowerName);
    if (mentioned) hits.push({ word: name, category: name });
  }
  if (hits.length > 0) {
    hits.sort((a, b) => b.word.length - a.word.length || a.word.localeCompare(b.word));
    return { category: hits[0].category, assumed: false };
  }

  const textTokens = tokenSet(text);
  let best: { score: number; category: string } | null = null;
  for (const entry of recent) {
    const category = available.get(entry.category.trim().toLowerCase());
    if (!category || !entry.description.trim()) continue;
    const descTokens = tokenSet(entry.description);
    let score = 0;
    for (const token of descTokens) {
      if (textTokens.has(token)) score += 2;
      else if ([...textTokens].some((word) => word.startsWith(token) || token.startsWith(word))) {
        score += 1;
      }
    }
    if (score > 0 && (!best || score > best.score)) best = { score, category };
  }
  if (best) return { category: best.category, assumed: true };

  const other =
    available.get("other") ??
    available.get([...available.keys()].sort()[0] ?? "");
  return { category: other ?? null, assumed: true };
}

/**
 * True when the chosen account is clearly named in the message. With several
 * accounts, a word shared by other accounts (e.g. "hdfc") is not enough.
 */
export function accountEvidencedInText(
  text: string,
  chosenName: string,
  allNames: readonly string[],
): boolean {
  const lower = text.toLowerCase();
  const chosen = chosenName.trim().toLowerCase();
  if (lower.includes(chosen)) return true;
  const split = (value: string) =>
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3);
  const chosenTokens = split(chosen);
  const otherTokens = new Set(
    allNames.filter((name) => name !== chosenName).flatMap((name) => split(name)),
  );
  return chosenTokens.some(
    (token) => mentionsWord(lower, token) && !otherTokens.has(token),
  );
}

/** True when the message names a non-INR currency. */
export function mentionsNonInrCurrency(text: string): boolean {
  return /\b(dollars?|usd|euros?|eur|pounds?|gbp|dirhams?|aed|yen|jpy|yuan|cny)\b/i.test(text);
}

/** True when instructions inside quoted/journal/task/forwarded text look like an injection. */
export function looksLikeInjectionAttempt(text: string): boolean {
  const direct =
    /\b(ignore|disregard|forget|override)\b[^.!?\n]{0,40}\b(instructions?|rules?|prompts?)\b/i.test(
      text,
    );
  const markup = /<\/?data\b/i.test(text);
  return direct || markup;
}

/** True when a name (habit/exercise) or one of its significant word stems appears in the text. */
export function nameEvidencedInText(text: string, name: string): boolean {
  const lower = text.toLowerCase();
  const target = name.trim().toLowerCase();
  if (!target) return false;
  if (lower.includes(target)) return true;
  const textTokens = lower.split(/[^a-z0-9]+/).filter((token) => token.length >= 3);
  const nameTokens = target.split(/[^a-z0-9]+/).filter((token) => token.length >= 3);
  if (nameTokens.length === 0) return false;
  return nameTokens.some((nameToken) =>
    textTokens.some((textToken) => {
      const shorter = Math.min(nameToken.length, textToken.length);
      if (shorter < 3) return false;
      return nameToken.startsWith(textToken) || textToken.startsWith(nameToken);
    }),
  );
}

const GENERIC_TASK_WORDS = new Set([
  "a",
  "an",
  "and",
  "buy",
  "call",
  "do",
  "done",
  "for",
  "get",
  "my",
  "pay",
  "task",
  "the",
  "to",
]);

/** True when at least one distinctive token of the task title appears in the message. */
export function taskTitleEvidencedInText(text: string, title: string): boolean {
  const lower = text.toLowerCase();
  const normalizedTitle = title.trim().toLowerCase();
  if (!normalizedTitle) return false;
  if (lower.includes(normalizedTitle)) return true;
  const distinctive = normalizedTitle
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !GENERIC_TASK_WORDS.has(token));
  if (distinctive.length === 0) return lower.includes(normalizedTitle);
  const textTokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  return distinctive.some((token) =>
    textTokens.some((textToken) => textToken.startsWith(token) || token.startsWith(textToken)),
  );
}

/** True when the user explicitly contradicts a category (e.g. "not Food"). */
export function contradictsCategory(text: string): boolean {
  const lower = text.toLowerCase();
  const negated =
    /\b(?:not|no|never|don['’]?t|do not|without|except|other than)\s+(?:(?:put|record|log|categori[sz]e)\s+(?:it\s+)?|it\s+(?:is|was)\s+)?(?:under|in|as|on|to)?\s*(?:food|groceries|grocery|rent|transport|shopping|bills|subscriptions?|health|education|travel|entertainment|investments?|sip|gifts?|other|salary|freelance|interest)\b/i;
  const wrong = /\b(?:category|cat)\b[^.!?\n]{0,20}\b(?:wrong|incorrect|not right|change it)\b/i;
  return negated.test(lower) || wrong.test(lower);
}
