export type DailyHookContext = {
  /** "YYYY-MM-DD" in the current user's timezone. */
  date: string;
};

export type BudgetAlertPayload = {
  title?: string;
  body?: string;
  url?: string;
  categoryName?: string;
  spentPaise?: number;
  limitPaise?: number;
  percent?: number;
};

export type HookPayloads = {
  dailyRollover: DailyHookContext;
  dayEnd: DailyHookContext;
  budgetAlert: BudgetAlertPayload;
};

export type HookName = keyof HookPayloads;

export type HookFn<K extends HookName = HookName> = (
  payload: HookPayloads[K],
) => void | Promise<void>;

const hookLists: { [K in HookName]: Array<HookFn<K>> } = {
  dailyRollover: [],
  dayEnd: [],
  budgetAlert: [],
};

/** Other modules register via addHook("dailyRollover", fn) and read these lists directly. */
export const onDailyRollover = hookLists.dailyRollover;
export const onDayEnd = hookLists.dayEnd;
export const onBudgetAlert = hookLists.budgetAlert;

export function addHook<K extends HookName>(name: K, fn: HookFn<K>): () => void {
  const list = hookLists[name] as Array<HookFn<K>>;
  list.push(fn);
  return () => {
    const index = list.indexOf(fn);
    if (index >= 0) list.splice(index, 1);
  };
}

export type RunHooksResult = {
  ran: number;
  failed: number;
  errors: string[];
};

export async function runHooks<K extends HookName>(
  name: K,
  payload: HookPayloads[K],
): Promise<RunHooksResult> {
  const list = [...(hookLists[name] as Array<HookFn<K>>)];
  const result: RunHooksResult = { ran: 0, failed: 0, errors: [] };
  for (const fn of list) {
    try {
      await fn(payload);
      result.ran += 1;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push(message);
      console.error(`[hooks] ${name} hook failed:`, error);
    }
  }
  return result;
}
