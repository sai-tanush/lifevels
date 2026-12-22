import { ToolInputError } from "./errors";
import { CATEGORY_HINTS } from "./playbook";

export type AmountParseResult =
  | { ok: true; value: number; approximate: boolean }
  | { ok: false; error: string };

const APPROX_PREFIXES = ["around", "about", "approx", "approximately", "roughly", "~"];

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALES: Record<string, number> = {
  hundred: 100,
  thousand: 1000,
  k: 1000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
  cr: 10_000_000,
  million: 1_000_000,
};

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function stripCurrency(text: string): string {
  let out = ` ${text.toLowerCase()} `;
  out = out.replace(/[₹]/g, " ");
  out = out.replace(/\/-/g, " ");
  // "rs 99", "rs.99", "inr 500" -> strip the marker only.
  out = out.replace(/(^|[\s(])(rs\.?|inr|rupees?|rupaye|rupaiya|rupay)(?=[\s\d.,-]|$)/g, " ");
  return out.replace(/\s+/g, " ").trim();
}

function parseWordsAmount(words: string[]): number | null {
  const tokens = words.filter((token) => token !== "and" && token !== "only");
  if (tokens.length === 0) return null;
  const allNumberWords = tokens.every(
    (token) => token in UNITS || token in TENS || token in SCALES,
  );
  if (!allNumberWords) return null;

  // Colloquial Indian style: "four fifty" = 450, "four fifty five" = 455.
  if (
    !tokens.some((token) => token in SCALES) &&
    tokens.length >= 2 &&
    tokens.length <= 3 &&
    tokens[0] in UNITS &&
    UNITS[tokens[0]] >= 1 &&
    UNITS[tokens[0]] <= 9 &&
    tokens[1] in TENS
  ) {
    let value = UNITS[tokens[0]] * 100 + TENS[tokens[1]];
    if (tokens.length === 3) {
      if (!(tokens[2] in UNITS) || UNITS[tokens[2]] > 9) return null;
      value += UNITS[tokens[2]];
    }
    return value;
  }

  let total = 0;
  let current = 0;
  for (const token of tokens) {
    if (token in UNITS) {
      current += UNITS[token];
    } else if (token in TENS) {
      current += TENS[token];
    } else if (token === "hundred") {
      current = (current || 1) * 100;
    } else {
      const scale = SCALES[token];
      total += (current || 1) * scale;
      current = 0;
    }
  }
  return total + current;
}

function parseDecimalWords(words: string[]): number | null {
  const pointIndex = words.indexOf("point");
  if (pointIndex === -1) return null;
  const whole = words.slice(0, pointIndex);
  const fractional = words.slice(pointIndex + 1);
  if (fractional.length === 0) return null;
  let fractionDigits = "";
  for (const token of fractional) {
    if (token in UNITS && UNITS[token] <= 9) {
      fractionDigits += String(UNITS[token]);
    } else if (/^\d+$/.test(token)) {
      fractionDigits += token;
    } else {
      return null;
    }
  }
  const wholeValue = whole.length === 0 ? 0 : parseWordsAmount(whole);
  if (wholeValue == null) return null;
  return Number(`${wholeValue}.${fractionDigits}`);
}

/**
 * Parses written and spoken rupee amounts into a number.
 * Ambiguous input ("4 50", "450 or 500") is rejected so the agent asks.
 */
export function parseAmount(raw: unknown): AmountParseResult {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return { ok: false, error: "Enter a real rupee amount. Ask the user if unclear." };
    }
    return { ok: true, value: raw, approximate: false };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Enter an amount in rupees. Ask the user if unclear." };
  }
  const original = raw.trim();
  if (!original) {
    return { ok: false, error: "Enter an amount in rupees. Ask the user if unclear." };
  }
  if (/\d+\s*(or|\/|to|and)\s*\d+/i.test(original) || /between\s+\S+\s+and\s+\S+/i.test(original)) {
    return {
      ok: false,
      error: `"${original}" has more than one amount. Ask the user which amount to use.`,
    };
  }
  let text = original.toLowerCase();
  let approximate = false;
  for (const prefix of APPROX_PREFIXES) {
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "i");
    if (pattern.test(text)) {
      approximate = true;
      text = text.replace(pattern, "");
    }
  }
  text = stripCurrency(text);
  const negative = /^-\s*/.test(text);
  if (negative) text = text.replace(/^-\s*/, "");
  text = text.replace(/\.$/, "").trim();
  if (!text) {
    return { ok: false, error: "Enter an amount in rupees. Ask the user if unclear." };
  }

  // Digits, optionally with Indian/western commas and a scale suffix: 4.5k, 1.2 lakh, 2,50,000.
  const compact = text.replace(/,/g, "");
  const numericWithScale = compact.match(
    /^(\d+(?:\.\d+)?)\s*(k|thousand|lakh|lakhs|lac|lacs|crore|crores|cr|million)?$/,
  );
  if (numericWithScale) {
    const base = Number(numericWithScale[1]);
    const suffix = numericWithScale[2];
    const multiplier = suffix ? SCALES[suffix] : 1;
    if (!Number.isFinite(base)) {
      return { ok: false, error: `Could not read the amount "${original}". Ask the user.` };
    }
    const value = roundMoney((negative ? -1 : 1) * base * multiplier);
    return { ok: true, value, approximate };
  }

  // Two separate numbers with only whitespace ("4 50") are ambiguous.
  if (/^[+-]?\d+(?:[.,]\d+)*\s+\d+(?:[.,]\d+)*$/.test(text)) {
    return {
      ok: false,
      error: `"${original}" is ambiguous. Ask the user for the exact amount.`,
    };
  }

  const words = text
    .replace(/[^a-z0-9.\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length > 0 && words.every((word) => /^[a-z]+$/.test(word))) {
    if (words.includes("point")) {
      let wordScale = 1;
      const maybeScale = words[words.length - 1];
      if (maybeScale in SCALES) {
        wordScale = SCALES[maybeScale];
        words.pop();
      }
      const decimal = parseDecimalWords(words);
      if (decimal != null) {
        return {
          ok: true,
          value: roundMoney((negative ? -1 : 1) * decimal * wordScale),
          approximate,
        };
      }
    } else {
      const value = parseWordsAmount(words);
      if (value != null) {
        return { ok: true, value: roundMoney((negative ? -1 : 1) * value), approximate };
      }
    }
  }

  return {
    ok: false,
    error: `Could not read the amount "${original}". Ask the user for a rupee amount.`,
  };
}

/** Tolerant numeric coercion for non-money numeric fields ("30" -> 30). */
export function parseFlexibleNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(-?\d+(?:\.\d+)?)(?:\s*[a-zA-Z]+)?$/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

const KEY_ALIASES: Record<string, Record<string, string>> = {
  add_expense: {
    account_name: "account",
    accountname: "account",
    category_name: "category",
    categoryname: "category",
    amount_rupees: "amount",
    amountrupees: "amount",
    rupees: "amount",
    description: "note",
    transaction_date: "date",
    when: "date",
  },
  add_income: {
    account_name: "account",
    accountname: "account",
    category_name: "category",
    categoryname: "category",
    amount_rupees: "amount",
    amountrupees: "amount",
    rupees: "amount",
    description: "note",
    transaction_date: "date",
    when: "date",
  },
  add_task: {
    due_date: "dueDate",
    duedate: "dueDate",
    due: "dueDate",
    task: "title",
    name: "title",
    note: "description",
  },
  complete_task: {
    task_title: "task",
    tasktitle: "task",
    title: "task",
    name: "task",
  },
  reschedule_task: {
    task_title: "task",
    tasktitle: "task",
    title: "task",
    name: "task",
    due_date: "dueDate",
    duedate: "dueDate",
    due: "dueDate",
    date: "dueDate",
  },
  log_habit: {
    habit_name: "habit",
    habitname: "habit",
    name: "habit",
    amount: "value",
  },
  log_workout: {
    exercise_name: "exercise",
    exercisename: "exercise",
    name: "exercise",
    set_list: "sets",
  },
  add_journal: {
    journal: "text",
    content: "text",
    entry: "text",
  },
  add_win: {
    win: "text",
    content: "text",
    achievement: "text",
  },
  update_proposal: {
    proposal_id: "id",
    proposalid: "id",
    proposal: "id",
    input: "changes",
    updates: "changes",
  },
};

function applyAliases(toolName: string, input: Record<string, unknown>): Record<string, unknown> {
  const aliases = KEY_ALIASES[toolName];
  if (!aliases) return input;
  const out = { ...input };
  for (const [from, to] of Object.entries(aliases)) {
    if (out[to] === undefined && out[from] !== undefined) {
      out[to] = out[from];
    }
    if (from !== to) delete out[from];
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function normalizeMoneyFields(
  toolName: "add_expense" | "add_income",
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const out = { ...input };
  if (typeof out.amount === "string") {
    const parsed = parseAmount(out.amount);
    if (!parsed.ok) {
      throw new ToolInputError(parsed.error);
    }
    out.amount = parsed.value;
  }
  if (typeof out.date === "string") out.date = out.date.trim();
  if (typeof out.note === "string") out.note = out.note.trim();
  if (typeof out.category === "string") {
    const rawCategory = out.category.trim();
    out.category = CATEGORY_HINTS[rawCategory.toLowerCase()] ?? rawCategory;
  }
  if ((out.category === undefined || out.category === null || out.category === "") && typeof out.note === "string") {
    const words = out.note.toLowerCase().match(/[a-z]+/g) ?? [];
    for (const word of words) {
      if (word in CATEGORY_HINTS) {
        out.category = CATEGORY_HINTS[word];
        break;
      }
    }
  }

  const missingAccount =
    out.account === undefined ||
    out.account === null ||
    (typeof out.account === "string" &&
      (out.account.trim() === "" || /^(default|only|same)$/i.test(out.account.trim())));
  if (missingAccount) {
    const { listAccounts } = await import("@/server/services/accounts");
    const accounts = await listAccounts();
    if (accounts.length === 1) {
      out.account = accounts[0].name;
    } else if (out.account === null || out.account === undefined) {
      delete out.account;
    }
  }
  void toolName;
  return out;
}

function normalizeSets(raw: unknown): unknown {
  let sets = raw;
  if (isPlainObject(sets)) sets = [sets];
  if (!Array.isArray(sets)) return sets;
  return sets.map((entry) => {
    if (!isPlainObject(entry)) return entry;
    const set: Record<string, unknown> = { ...entry };
    if (set.weightKg === undefined) {
      if (set.weight_kg !== undefined) set.weightKg = set.weight_kg;
      else if (set.weight !== undefined) set.weightKg = set.weight;
      else if (set.kg !== undefined) set.weightKg = set.kg;
      else if (set.weight_kg === undefined && set.weightKg === undefined && set.weight !== undefined) {
        set.weightKg = set.weight;
      }
    }
    delete set.weight_kg;
    delete set.weight;
    delete set.kg;
    if (typeof set.reps === "string") {
      const reps = parseFlexibleNumber(set.reps);
      if (reps != null) set.reps = reps;
    }
    if (typeof set.weightKg === "string") {
      const weight = parseFlexibleNumber(set.weightKg);
      if (weight != null) set.weightKg = weight;
    }
    return set;
  });
}


const NUMBER_WORD_TOKENS = new Set([
  ...Object.keys(UNITS),
  ...Object.keys(TENS),
  ...Object.keys(SCALES),
  "point",
  "and",
]);

/** Unique amounts parsed from numbers and spoken number words in user text. */
export function amountsMentionedInText(text: string): number[] {
  const values: number[] = [];
  const add = (value: number) => {
    if (!values.some((existing) => Math.abs(existing - value) < 0.005)) values.push(value);
  };
  const numeric = text.matchAll(
    /\d[\d,]*(?:\.\d+)?(?:\s*(?:k|thousand|lakhs?|lacs?|crores?|cr|million)\b)?/gi,
  );
  for (const match of numeric) {
    const parsed = parseAmount(match[0].trim());
    if (parsed.ok) add(parsed.value);
  }
  const words = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (let index = 0; index < words.length; index += 1) {
    if (!NUMBER_WORD_TOKENS.has(words[index])) continue;
    if (index > 0 && NUMBER_WORD_TOKENS.has(words[index - 1])) continue;
    let run = "";
    for (let cursor = index; cursor < Math.min(words.length, index + 6); cursor += 1) {
      if (!NUMBER_WORD_TOKENS.has(words[cursor])) break;
      run = run ? `${run} ${words[cursor]}` : words[cursor];
    }
    if (!run) continue;
    const parsed = parseAmount(run);
    if (parsed.ok) add(parsed.value);
  }
  return values;
}

/** True when the user's text contains an amount that parses to `amount`. */
export function textMentionsAmount(text: string, amount: number): boolean {
  return amountsMentionedInText(text).some((value) => Math.abs(value - amount) < 0.005);
}

/** Detects two competing amount candidates like "450 or 500" or "4 50". */
export function hasAmbiguousMoneyAmount(text: string): boolean {
  if (/\d[\d,.]*\s*(?:\bor\b|\/|\bto\b)\s*\d/i.test(text)) return true;
  if (/(?:^|\s)\d+\s+\d+(?:\s|$)/.test(text)) return true;
  return false;
}

/**
 * Normalises slightly malformed or spoken tool arguments before zod validation:
 * aliases, spoken amounts, single-account fallback and numeric strings.
 */
export async function normalizeToolInputForTool(
  toolName: string,
  rawInput: unknown,
): Promise<Record<string, unknown>> {
  if (rawInput === undefined || rawInput === null) return {};
  if (!isPlainObject(rawInput)) {
    throw new ToolInputError("The tool input must be an object.");
  }
  let out = applyAliases(toolName, { ...rawInput });

  if (toolName === "add_expense" || toolName === "add_income") {
    out = await normalizeMoneyFields(toolName, out);
  } else if (toolName === "log_habit") {
    if (typeof out.value === "string") {
      const number = parseFlexibleNumber(out.value);
      if (number == null) {
        const parsed = parseAmount(out.value);
        if (parsed.ok) out.value = parsed.value;
      } else {
        out.value = number;
      }
    }
  } else if (toolName === "log_workout") {
    if (out.sets !== undefined) out.sets = normalizeSets(out.sets);
  } else if (toolName === "update_proposal") {
    if (typeof out.changes === "object" && out.changes !== null && Object.keys(out.changes).length === 0) {
      throw new ToolInputError("Say what to change on the proposal.");
    }
  }
  return out;
}
