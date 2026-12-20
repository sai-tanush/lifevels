export type QuickActionResult = { ok: true; id?: string } | { ok: false; error: string };

export type QuickAddOptions = {
  expenseCategories: Array<{ id: string; name: string }>;
};

export type ReminderActionState = { error?: string; success?: string } | undefined;
