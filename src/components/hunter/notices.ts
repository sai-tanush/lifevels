export type QuestNoticeState = "active" | "cleared" | "failed";
export type QuestNoticeTone = "info" | "success" | "danger";

export function questLabel(title: string): string {
  return title.trim().toLowerCase() === "daily quest" ? "Strength Training" : title;
}

export function questNoticeKey(date: string, state: QuestNoticeState): string {
  return `${date}:${state}:quest`;
}

/**
 * Claims a once-per-key notification slot for the day, persisted in localStorage.
 * Returns true only for the first caller; the stored key marks the notice as dismissed
 * so navigating between Hunter pages does not replay it.
 */
export function claimOnceKey(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const storageKey = `hunter-dismissed:${key}`;
    if (window.localStorage.getItem(storageKey) === "1") return false;
    window.localStorage.setItem(storageKey, "1");
    return true;
  } catch {
    // Storage may be unavailable (private mode); allow the notice once per mount.
    return true;
  }
}

export function questNoticeForState(
  title: string,
  state: QuestNoticeState,
  options: { remaining?: number; rewardXp?: number } = {},
): {
  title: string;
  message: string;
  tone: QuestNoticeTone;
  autoDismissMs: number;
} {
  const label = questLabel(title);
  if (state === "cleared") {
    const xp = options.rewardXp ?? 0;
    return {
      title: "Quest Cleared",
      message: `DAILY QUEST: ${label} cleared.${xp > 0 ? ` +${xp} XP banked.` : ""}`,
      tone: "success",
      autoDismissMs: 4400,
    };
  }
  if (state === "failed") {
    return {
      title: "Penalty Zone",
      message: `DAILY QUEST: ${label} failed. Penalty Zone active — clear today's quest to recover.`,
      tone: "danger",
      autoDismissMs: 4400,
    };
  }
  const remaining = options.remaining;
  const tail =
    remaining !== undefined
      ? `${remaining} objective${remaining === 1 ? "" : "s"} remaining before midnight.`
      : "Clear every objective before midnight.";
  return {
    title: "Daily Quest",
    message: `DAILY QUEST: ${label} has arrived. ${tail}`,
    tone: "info",
    autoDismissMs: 4400,
  };
}
