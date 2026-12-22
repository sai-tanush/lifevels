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
  if (lower.includes(category)) return true;
  for (const [word, mapped] of Object.entries(CATEGORY_HINTS)) {
    if (mapped.toLowerCase() === category && mentionsWord(lower, word)) return true;
  }
  return false;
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
