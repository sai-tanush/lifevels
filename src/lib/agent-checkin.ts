/** Shared constants and pure helpers for the evening check-in. */
export const AGENT_CHECKIN_KEY = "evening_checkin";
export const AGENT_CHECKIN_TIME = "21:00";
export const AGENT_CHECKIN_TITLE = "Anything to log today?";
export const AGENT_CHECKIN_URL = "/dashboard?agent=checkin";
export const AGENT_CHECKIN_PREFILL = "Here is what I did today:";
export const GYM_PLANNED_DAYS_KEY = "gym.planned_days";
export const QUIET_HOURS_START_KEY = "notifications.quiet_hours_start";
export const QUIET_HOURS_END_KEY = "notifications.quiet_hours_end";
export const QUIET_HOURS_DEFAULT_START = "22:00";
export const QUIET_HOURS_DEFAULT_END = "07:00";

export type CheckinGapKind = "habits" | "journal" | "workout" | "tasks";

export type CheckinGap = {
  kind: CheckinGapKind;
  label: string;
};

export type CheckinGapsInput = {
  habitNamesNotLogged: string[];
  journalEmpty: boolean;
  workoutMissing: boolean;
  openTasksDue: string[];
};

function parseHM(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

/** True when local time "HH:MM" falls inside [start, end), wrapping past midnight. */
export function isInQuietHours(localTime: string, start: string, end: string): boolean {
  const time = parseHM(localTime);
  const from = parseHM(start);
  const to = parseHM(end);
  if (time === null || from === null || to === null) return false;
  if (from === to) return false;
  if (from < to) return time >= from && time < to;
  return time >= from || time < to;
}

/** Deterministic gap list for today's check-in. Empty means send nothing. */
export function computeCheckinGaps(input: CheckinGapsInput): CheckinGap[] {
  const gaps: CheckinGap[] = [];
  if (input.habitNamesNotLogged.length > 0) {
    const names = input.habitNamesNotLogged.slice(0, 3).join(", ");
    const extra =
      input.habitNamesNotLogged.length > 3
        ? ` +${input.habitNamesNotLogged.length - 3} more`
        : "";
    gaps.push({ kind: "habits", label: `Habits not logged: ${names}${extra}` });
  }
  if (input.journalEmpty) gaps.push({ kind: "journal", label: "Journal is empty" });
  if (input.workoutMissing) gaps.push({ kind: "workout", label: "Workout planned today" });
  if (input.openTasksDue.length > 0) {
    const count = input.openTasksDue.length;
    const first = input.openTasksDue[0];
    gaps.push({
      kind: "tasks",
      label: count === 1 ? `Task due today: ${first}` : `${count} tasks due today`,
    });
  }
  return gaps;
}

/** Short plain summary for the push body. */
export function summarizeCheckinGaps(gaps: CheckinGap[]): string {
  const short = gaps.map((gap) => {
    if (gap.kind === "habits") return "habits not logged";
    if (gap.kind === "journal") return "journal empty";
    if (gap.kind === "workout") return "workout planned";
    const match = /^(\d+) tasks due today$/.exec(gap.label);
    return match ? `${match[1]} tasks due` : "task due today";
  });
  return `${short.join(", ")}.`.replace(/^./, (char) => char.toUpperCase());
}

export function checkinPushPayload(gaps: CheckinGap[]): {
  title: string;
  body: string;
  url: string;
} {
  return {
    title: AGENT_CHECKIN_TITLE,
    body: summarizeCheckinGaps(gaps),
    url: AGENT_CHECKIN_URL,
  };
}
