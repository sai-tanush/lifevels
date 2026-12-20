"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createQuickExpenseAction,
  createQuickTaskAction,
  createQuickWeightAction,
  createQuickWinAction,
  getQuickAddOptionsAction,
} from "./actions";
import type { QuickActionResult } from "./types";

type MiniFormProps = {
  onDone?: (result: QuickActionResult) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
};

function FormFooter({
  pending,
  onCancel,
  label,
}: {
  pending: boolean;
  onCancel?: () => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
      {onCancel ? (
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      ) : null}
    </div>
  );
}

function ErrorLine({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-[12px] text-danger">
      {error}
    </p>
  );
}

export function TaskMiniForm({ onDone, onCancel, autoFocus }: MiniFormProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | undefined>();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "");
    const priority = String(data.get("priority") ?? "medium");
    const form = event.currentTarget;
    startTransition(async () => {
      setError(undefined);
      const result = await createQuickTaskAction({ title, priority });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      form.reset();
      router.refresh();
      onDone?.(result);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="quick-task-title">Task</Label>
        <Input
          id="quick-task-title"
          name="title"
          placeholder="What needs doing?"
          autoFocus={autoFocus}
          autoComplete="off"
          maxLength={200}
          required
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="quick-task-priority">Priority</Label>
          <NativeSelect id="quick-task-priority" name="priority" defaultValue="medium">
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </NativeSelect>
        </div>
        <FormFooter pending={pending} onCancel={onCancel} label="Add task" />
      </div>
      <p className="text-[12px] text-text-muted">Due today. Change the date later on the Tasks page.</p>
      <ErrorLine error={error} />
    </form>
  );
}

export function WinMiniForm({ onDone, onCancel, autoFocus }: MiniFormProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | undefined>();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = String(data.get("text") ?? "");
    const form = event.currentTarget;
    startTransition(async () => {
      setError(undefined);
      const result = await createQuickWinAction({ text });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      form.reset();
      router.refresh();
      onDone?.(result);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="quick-win-text">Win</Label>
        <Textarea
          id="quick-win-text"
          name="text"
          placeholder="What went well?"
          autoFocus={autoFocus}
          maxLength={500}
          rows={2}
          required
          className="min-h-[64px]"
        />
      </div>
      <FormFooter pending={pending} onCancel={onCancel} label="Save win" />
      <ErrorLine error={error} />
    </form>
  );
}

export function ExpenseMiniForm({ onDone, onCancel, autoFocus }: MiniFormProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | undefined>();
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([]);
  const [loadingCategories, setLoadingCategories] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    getQuickAddOptionsAction()
      .then((options) => {
        if (!cancelled) setCategories(options.expenseCategories);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCategories(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = String(data.get("amount") ?? "");
    const categoryId = String(data.get("categoryId") ?? "");
    const note = String(data.get("note") ?? "");
    const form = event.currentTarget;
    startTransition(async () => {
      setError(undefined);
      const result = await createQuickExpenseAction({
        amount,
        categoryId: categoryId || undefined,
        note: note || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      form.reset();
      router.refresh();
      onDone?.(result);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="quick-expense-amount">Amount (₹)</Label>
          <Input
            id="quick-expense-amount"
            name="amount"
            inputMode="decimal"
            placeholder="250"
            autoFocus={autoFocus}
            autoComplete="off"
            className="tabular-nums"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quick-expense-category">Category</Label>
          <NativeSelect
            id="quick-expense-category"
            name="categoryId"
            defaultValue=""
            disabled={loadingCategories}
          >
            <option value="">{loadingCategories ? "Loading…" : "Uncategorised"}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="quick-expense-note">Note (optional)</Label>
        <Input
          id="quick-expense-note"
          name="note"
          placeholder="Lunch, cab, groceries…"
          autoComplete="off"
          maxLength={200}
        />
      </div>
      <FormFooter pending={pending} onCancel={onCancel} label="Add expense" />
      <ErrorLine error={error} />
    </form>
  );
}

export function WeightMiniForm({ onDone, onCancel, autoFocus }: MiniFormProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | undefined>();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const weight = String(data.get("weight") ?? "");
    const form = event.currentTarget;
    startTransition(async () => {
      setError(undefined);
      const result = await createQuickWeightAction({ weight });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      form.reset();
      router.refresh();
      onDone?.(result);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="quick-weight">Weight (kg)</Label>
        <Input
          id="quick-weight"
          name="weight"
          type="number"
          inputMode="decimal"
          step="0.1"
          min="1"
          max="500"
          placeholder="72.5"
          autoFocus={autoFocus}
          autoComplete="off"
          className="tabular-nums"
          required
        />
      </div>
      <FormFooter pending={pending} onCancel={onCancel} label="Save weight" />
      <p className="text-[12px] text-text-muted">Logs today. Existing weight for today is updated.</p>
      <ErrorLine error={error} />
    </form>
  );
}
