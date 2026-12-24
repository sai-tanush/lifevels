import { addDays, isValidISODate, parseISODate, type ISODate } from "./dates";

export type QuickTaskPriority = "low" | "medium" | "high" | "urgent";

export type QuickTaskArea = { id: string; name: string };

export type ParsedQuickTask = {
  title: string;
  dueDate: ISODate | null;
  priority: QuickTaskPriority | null;
  areaId: string | null;
};

export type ParseQuickTaskOptions = {
  /** Today's date in the user's timezone. */
  today: ISODate;
  areas?: ReadonlyArray<QuickTaskArea>;
};

const PRIORITY_BY_TOKEN: Record<string, QuickTaskPriority> = {
  p1: "urgent",
  p2: "high",
  p3: "medium",
  p4: "low",
};

const WEEKDAY_BY_TOKEN: Record<string, number> = {
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
  sun: 7,
  sunday: 7,
};

const MONTH_BY_TOKEN: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const WEEKDAY_PATTERN =
  "mon(?:day)?|tue(?:sday|s)?|wed(?:nesday)?|thu(?:rsday|rs)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";

// Keep date words out of domains and other dotted tokens ("monday.com").
const TOKEN_START = "(?<![#\\w])(?<!\\w\\.)";
const TOKEN_END = "(?![#\\w])(?!\\.\\w)";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function toISODate(year: number, month: number, day: number): ISODate | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  return isValidISODate(iso) ? iso : null;
}

function normalizeAreaName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

type ReplaceResult = { text: string; value?: ISODate };

function replaceLastValid(
  text: string,
  pattern: RegExp,
  resolve: (match: RegExpExecArray) => { value?: ISODate } | null,
): ReplaceResult {
  const globalPattern = new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
  );
  let chosen: { index: number; length: number; value?: ISODate } | null = null;
  let match: RegExpExecArray | null;
  while ((match = globalPattern.exec(text)) !== null) {
    if (match[0].length === 0) {
      globalPattern.lastIndex += 1;
      continue;
    }
    const resolved = resolve(match);
    if (resolved) chosen = { index: match.index, length: match[0].length, ...resolved };
  }
  if (!chosen) return { text };
  return {
    text: text.slice(0, chosen.index) + " " + text.slice(chosen.index + chosen.length),
    value: chosen.value,
  };
}

/**
 * Dependency-free natural-language parser for quick-add task text. Pulls out
 * due dates (relative to `today`), priority tokens and #area tags, and leaves
 * unmatched text (including unknown #tags) in the title.
 */
export function parseQuickTaskInput(
  input: string,
  options: ParseQuickTaskOptions,
): ParsedQuickTask {
  const { today, areas = [] } = options;
  let text = input;
  let dueDate: ISODate | null = null;
  let priority: QuickTaskPriority | null = null;
  let areaId: string | null = null;

  {
    const result = replaceLastValid(
      text,
      new RegExp(`${TOKEN_START}in\\s+(\\d{1,4})\\s+days?${TOKEN_END}`, "gi"),
      (match) => {
        const days = Number(match[1]);
        if (!Number.isFinite(days) || days < 0 || days > 3650) return null;
        return { value: addDays(today, days) };
      },
    );
    text = result.text;
    if (result.value) dueDate = result.value;
  }

  {
    const result = replaceLastValid(
      text,
      new RegExp(`${TOKEN_START}(\\d{4}-\\d{2}-\\d{2})${TOKEN_END}`, "g"),
      (match) => {
        const iso = match[1];
        if (!isValidISODate(iso)) return null;
        return { value: iso };
      },
    );
    text = result.text;
    if (result.value) dueDate = result.value;
  }

  {
    const result = replaceLastValid(
      text,
      new RegExp(`${TOKEN_START}(\\d{1,2})\\s+([A-Za-z]{3,9})(?:\\s+(\\d{4}))?${TOKEN_END}`, "g"),
      (match) => {
        const month = MONTH_BY_TOKEN[match[2].toLowerCase()];
        if (!month) return null;
        const day = Number(match[1]);
        const yearRaw = match[3];
        if (yearRaw) {
          const iso = toISODate(Number(yearRaw), month, day);
          return iso ? { value: iso } : null;
        }
        const startYear = Number(today.slice(0, 4));
        for (let offset = 0; offset < 8; offset += 1) {
          const iso = toISODate(startYear + offset, month, day);
          if (iso && iso >= today) return { value: iso };
        }
        return null;
      },
    );
    text = result.text;
    if (result.value) dueDate = result.value;
  }

  {
    const result = replaceLastValid(
      text,
      new RegExp(`${TOKEN_START}next\\s+week${TOKEN_END}`, "gi"),
      () => ({
        value: addDays(today, 7),
      }),
    );
    text = result.text;
    if (result.value) dueDate = result.value;
  }

  {
    const result = replaceLastValid(
      text,
      new RegExp(`${TOKEN_START}(today|tomorrow|tmr)${TOKEN_END}`, "gi"),
      (match) => {
        const lower = match[1].toLowerCase();
        return { value: lower === "today" ? today : addDays(today, 1) };
      },
    );
    text = result.text;
    if (result.value) dueDate = result.value;
  }

  {
    const weekdayPattern = new RegExp(
      `${TOKEN_START}(?:next\\s+)?(${WEEKDAY_PATTERN})${TOKEN_END}`,
      "gi",
    );
    const result = replaceLastValid(text, weekdayPattern, (match) => {
      const target = WEEKDAY_BY_TOKEN[match[1].toLowerCase()];
      if (!target) return null;
      const jsDay = parseISODate(today).getUTCDay();
      const current = jsDay === 0 ? 7 : jsDay;
      let delta = (target - current + 7) % 7;
      if (delta === 0) delta = 7;
      return { value: addDays(today, delta) };
    });
    text = result.text;
    if (result.value) dueDate = result.value;
  }

  text = text.replace(/(?<![#\w])(p[1-4])(?![#\w])(?!\.\w)/gi, (_match, token: string) => {
    priority = PRIORITY_BY_TOKEN[token.toLowerCase()] ?? null;
    return " ";
  });

  text = text.replace(
    /(?<![\w#])#([A-Za-z0-9_-]+)(?![A-Za-z0-9_-])(?!\.\w)/g,
    (match, token: string) => {
      const lower = token.toLowerCase();
      const area =
        areas.find((item) => item.name.toLowerCase() === lower) ??
        areas.find((item) => normalizeAreaName(item.name) === normalizeAreaName(token));
      if (!area) return match;
      areaId = area.id;
      return " ";
    },
  );

  const cleaned = text.replace(/\s+/g, " ").trim();
  return {
    title: cleaned || input.trim(),
    dueDate,
    priority,
    areaId,
  };
}
