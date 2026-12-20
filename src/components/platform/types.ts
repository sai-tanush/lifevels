export type QuickActionResult = { ok: true; id?: string } | { ok: false; error: string };

export type QuickAddOptions = {
  expenseCategories: Array<{ id: string; name: string }>;
};
