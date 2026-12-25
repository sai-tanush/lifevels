import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");

let financeActions: typeof import("@/app/(lifeos)/finance/actions");
let taskActions: typeof import("@/app/(lifeos)/tasks/actions");
let dailyActions: typeof import("@/app/(lifeos)/daily/actions");
let trackerActions: typeof import("@/components/trackers/actions");
let bodyActions: typeof import("@/components/body/actions");
let learningActions: typeof import("@/components/learning/actions");
let platformActions: typeof import("@/components/platform/actions");
let gymActions: typeof import("@/app/(hunter)/gym/actions");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-actions-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  financeActions = await import("@/app/(lifeos)/finance/actions");
  taskActions = await import("@/app/(lifeos)/tasks/actions");
  dailyActions = await import("@/app/(lifeos)/daily/actions");
  trackerActions = await import("@/components/trackers/actions");
  bodyActions = await import("@/components/body/actions");
  learningActions = await import("@/components/learning/actions");
  platformActions = await import("@/components/platform/actions");
  gymActions = await import("@/app/(hunter)/gym/actions");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function formData(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(values)) fd.set(key, value);
  return fd;
}

function expectFailure(result: unknown) {
  expect(result).toMatchObject({ ok: false });
  const error = (result as { error?: unknown }).error;
  expect(typeof error).toBe("string");
  expect(String(error).length).toBeGreaterThan(0);
}

describe("finance server actions reject invalid payloads", () => {
  const base = {
    date: "2026-12-20",
    amountPaise: 100,
    type: "expense",
    categoryId: null,
    account: null,
    note: null,
  };

  it("rejects negative, zero, unsafe, non-integer and invalid transaction payloads", async () => {
    expectFailure(await financeActions.createTransactionAction({ ...base, amountPaise: -1 } as never));
    expectFailure(await financeActions.createTransactionAction({ ...base, amountPaise: 0 } as never));
    expectFailure(
      await financeActions.createTransactionAction({ ...base, amountPaise: 1.5 } as never),
    );
    expectFailure(
      await financeActions.createTransactionAction({
        ...base,
        amountPaise: Number.MAX_SAFE_INTEGER + 1,
      } as never),
    );
    expectFailure(
      await financeActions.createTransactionAction({ ...base, date: "2026-02-30" } as never),
    );
    expectFailure(
      await financeActions.createTransactionAction({ ...base, type: "transfer" } as never),
    );
    expectFailure(
      await financeActions.createTransactionAction({ ...base, note: "x".repeat(201) } as never),
    );
    expectFailure(await financeActions.updateTransactionAction("", base as never));
    expectFailure(await financeActions.deleteTransactionAction(""));
    expectFailure(await financeActions.restoreTransactionAction({} as never));
  });

  it("rejects invalid category, recurring, budget, savings and import payloads", async () => {
    expectFailure(
      await financeActions.createCategoryAction({ name: "  ", type: "expense", icon: "circle", color: "gray" }),
    );
    expectFailure(
      await financeActions.createRecurringAction({
        name: "",
        type: "expense",
        amountPaise: 100,
        categoryId: null,
        frequency: "monthly",
        dayOfMonth: 1,
        startDate: "2026-12-20",
        endDate: null,
        account: null,
        note: null,
        active: true,
      }),
    );
    expectFailure(
      await financeActions.createRecurringAction({
        name: "Bad rule",
        type: "expense",
        amountPaise: 0,
        categoryId: null,
        frequency: "monthly",
        dayOfMonth: 1,
        startDate: "2026-12-20",
        endDate: null,
        account: null,
        note: null,
        active: true,
      }),
    );
    expectFailure(
      await financeActions.createRecurringAction({
        name: "Bad date",
        type: "expense",
        amountPaise: 100,
        categoryId: null,
        frequency: "monthly",
        dayOfMonth: 1,
        startDate: "2026-02-30",
        endDate: null,
        account: null,
        note: null,
        active: true,
      }),
    );
    expectFailure(
      await financeActions.setBudgetAction({ categoryId: "", month: "2026-12", limitPaise: 100 }),
    );
    expectFailure(
      await financeActions.setBudgetAction({ categoryId: "cat", month: "2026-13", limitPaise: 100 }),
    );
    expectFailure(
      await financeActions.setBudgetAction({ categoryId: "cat", month: "2026-12", limitPaise: 0 }),
    );
    expectFailure(
      await financeActions.createSavingsGoalAction({
        name: "",
        targetPaise: 100,
        deadline: null,
        note: null,
      } as never),
    );
    expectFailure(
      await financeActions.createSavingsGoalAction({
        name: "Goal",
        targetPaise: 0,
        deadline: null,
        note: null,
      } as never),
    );
    expectFailure(
      await financeActions.createSavingsGoalAction({
        name: "Goal",
        targetPaise: 100,
        deadline: "2026-02-30",
        note: null,
      } as never),
    );
    expectFailure(
      await financeActions.addSavingsEntryAction({
        goalId: "",
        date: "2026-12-20",
        amountPaise: 100,
        note: null,
      } as never),
    );
    expectFailure(await financeActions.importTransactionsAction([]));
    expectFailure(
      await financeActions.importTransactionsAction([
        { date: "2026-02-30", note: "x", amountPaise: 100, type: "expense", categoryId: null } as never,
      ]),
    );
    const tooMany = Array.from({ length: 3001 }, () => ({
      date: "2026-12-20",
      note: "row",
      amountPaise: 100,
      type: "expense" as const,
      categoryId: null,
    }));
    expectFailure(await financeActions.importTransactionsAction(tooMany));
  });
});

describe("task and daily server actions reject invalid payloads", () => {
  it("rejects empty titles, bad dates and bad enums without throwing", async () => {
    expect(await taskActions.saveTaskAction(undefined, formData({ title: "   " }))).toMatchObject({
      error: expect.any(String),
    });
    expect(await taskActions.quickAddTaskAction({ title: "" })).toMatchObject({
      error: expect.any(String),
    });
    expect(await taskActions.quickAddTaskAction({ title: "a".repeat(3000) })).toMatchObject({
      error: "Keep it under 200 characters.",
    });
    expect(
      await taskActions.quickAddTaskAction({ title: "Valid", dueDate: "not-a-date" }),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await taskActions.quickAddTaskAction({ title: "Valid", priority: "extreme" as never }),
    ).toMatchObject({ error: expect.any(String) });
    expect(await taskActions.toggleTaskAction("", true)).toMatchObject({
      error: expect.any(String),
    });
    expect(await taskActions.setTaskStatusAction("", "done")).toMatchObject({
      error: expect.any(String),
    });
    expect(await taskActions.deleteTaskAction("")).toMatchObject({ error: expect.any(String) });
    expect(await taskActions.scheduleTaskAction("id", "not-a-date")).toMatchObject({
      error: expect.any(String),
    });
  });

  it("rejects invalid daily entries, wins and tracker logs", async () => {
    expect(await dailyActions.saveTop3Action("bad-date", ["a"])).toMatchObject({
      error: expect.any(String),
    });
    expect(await dailyActions.saveTop3Action("2026-12-20", ["1", "2", "3", "4"])).toMatchObject({
      error: expect.any(String),
    });
    expect(
      await dailyActions.saveJournalAction("2026-12-20", "x".repeat(20_001)),
    ).toMatchObject({ error: expect.any(String) });
    expect(await dailyActions.saveReflectionAction("2026-12-20", 9, 3)).toMatchObject({
      error: expect.any(String),
    });
    expect(await dailyActions.addWinAction({ date: "2026-12-20", text: "   " })).toMatchObject({
      error: expect.any(String),
    });
    expect(await dailyActions.addWinAction({ date: "bad", text: "A win" })).toMatchObject({
      error: expect.any(String),
    });
    expect(await dailyActions.deleteWinAction("")).toMatchObject({ error: expect.any(String) });
    expect(
      await dailyActions.logTrackerAction({ trackerId: "t", date: "2026-12-20", value: -1 }),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await dailyActions.logTrackerAction({ trackerId: "t", date: "2026-12-20", value: 100_001 }),
    ).toMatchObject({ error: expect.any(String) });
  });
});

describe("tracker, body and learning server actions reject invalid payloads", () => {
  it("rejects bad tracker creation and logging form data", async () => {
    expect(
      await trackerActions.createTrackerAction(
        undefined,
        formData({ name: "  ", kind: "count", targetPeriod: "day" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await trackerActions.createTrackerAction(
        undefined,
        formData({ name: "Bad kind", kind: "weird", targetPeriod: "day" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await trackerActions.quickLogTrackerAction(
        undefined,
        formData({ trackerId: "t", date: "2026-12-20", value: "-5" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await trackerActions.toggleBoolTrackerAction(
        undefined,
        formData({ trackerId: "", date: "2026-12-20" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await trackerActions.updateTrackerAction(undefined, formData({ id: "", name: "x" })),
    ).toMatchObject({ error: expect.any(String) });
  });

  it("rejects invalid body metrics and targets", async () => {
    expect(
      await bodyActions.saveBodyMetricAction(
        undefined,
        formData({ date: "2026-02-30", weight: "72" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await bodyActions.saveBodyMetricAction(undefined, formData({ date: "2026-12-20" })),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await bodyActions.saveBodyMetricAction(
        undefined,
        formData({ date: "2026-12-20", weight: "-5" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await bodyActions.saveBodyTargetsAction(undefined, formData({ target_weight: "9999" })),
    ).toMatchObject({ error: expect.any(String) });
  });

  it("rejects invalid learning fields, items, sessions and notes", async () => {
    expect(await learningActions.createFieldAction(undefined, formData({ name: "   " }))).toMatchObject({
      error: expect.any(String),
    });
    expect(await learningActions.createItemAction(undefined, formData({ fieldId: "" }))).toMatchObject({
      error: expect.any(String),
    });
    expect(
      await learningActions.createItemAction(
        undefined,
        formData({ fieldId: "f", title: "Item", type: "weird" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await learningActions.createItemAction(
        undefined,
        formData({ fieldId: "f", title: "Item", type: "book", url: "ftp://example.com" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await learningActions.createItemAction(
        undefined,
        formData({ fieldId: "f", title: "Item", type: "book", progressPct: "120" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(await learningActions.logSessionAction(undefined, formData({ fieldId: "" }))).toMatchObject({
      error: expect.any(String),
    });
    expect(
      await learningActions.logSessionAction(
        undefined,
        formData({ fieldId: "f", date: "2026-12-20", minutes: "0" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await learningActions.logSessionAction(
        undefined,
        formData({ fieldId: "f", date: "2026-02-30", minutes: "30" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(await learningActions.createNoteAction(undefined, formData({ text: "  " }))).toMatchObject({
      error: expect.any(String),
    });
    expect(
      await learningActions.createNoteAction(undefined, formData({ text: "x".repeat(601) })),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      await learningActions.createNoteAction(
        undefined,
        formData({ text: "Note", date: "2026-02-30" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
  });
});

describe("platform quick-add and gym actions reject invalid payloads", () => {
  it("rejects invalid quick task, win, expense and weight inputs", async () => {
    expectFailure(await platformActions.createQuickTaskAction({ title: "  " }));
    expectFailure(
      await platformActions.createQuickTaskAction({ title: "Task", priority: "extreme" }),
    );
    expectFailure(await platformActions.createQuickTaskAction({ title: "Task", dueDate: "bad" }));
    expectFailure(await platformActions.createQuickWinAction({ text: "" }));
    expectFailure(await platformActions.createQuickWinAction({ text: "Win", date: "bad" }));
    expectFailure(await platformActions.createQuickExpenseAction({ amount: "" }));
    expectFailure(await platformActions.createQuickExpenseAction({ amount: "abc" }));
    expectFailure(await platformActions.createQuickExpenseAction({ amount: "0" }));
    expectFailure(await platformActions.createQuickExpenseAction({ amount: "-5" }));
    expectFailure(await platformActions.createQuickExpenseAction({ amount: "12.345" }));
    expectFailure(await platformActions.createQuickExpenseAction({ amount: "9".repeat(21) }));
    expectFailure(
      await platformActions.createQuickExpenseAction({
        amount: "99999999999999999999",
      }),
    );
    expectFailure(await platformActions.createQuickWeightAction({ weight: "0" }));
    expectFailure(await platformActions.createQuickWeightAction({ weight: "-5" }));
    expectFailure(await platformActions.createQuickWeightAction({ weight: "501" }));
    expectFailure(await platformActions.createQuickWeightAction({ weight: "abc" }));
  });

  it("rejects invalid gym action inputs", async () => {
    expectFailure(await gymActions.renameHunterAction({ name: "  " }));
    expectFailure(await gymActions.setTitleAction({ title: "" }));
    expectFailure(await gymActions.allocateStatAction({ stat: "BAD" }));
    expectFailure(
      await gymActions.incrementQuestAction({ questId: "q", index: -1, amount: 1 }),
    );
    expectFailure(
      await gymActions.incrementQuestAction({ questId: "q", index: 0, amount: 0 }),
    );
    expectFailure(
      await gymActions.decrementQuestAction({ questId: "q", index: 0, amount: -1 }),
    );
    expectFailure(await gymActions.updateTemplateAction({ title: "", requirements: [] }));
    expectFailure(await gymActions.addSetAction({ workoutId: "", exerciseId: "" }));
    expectFailure(
      await gymActions.addSetAction({
        workoutId: "w",
        exerciseId: "e",
        reps: -1,
      }),
    );
    expectFailure(await gymActions.finishWorkoutAction({ workoutId: "" }));
    expectFailure(await gymActions.discardWorkoutAction({ workoutId: "" }));
  });
});
