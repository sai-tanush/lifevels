"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Plus, Repeat, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/lifeos/empty-state";
import { areaColorVar } from "@/lib/area-colors";
import { formatDate, formatWeekday } from "@/lib/dates";
import { resolveIcon } from "@/lib/icons";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import {
  createRecurringAction,
  deleteRecurringAction,
  toggleRecurringAction,
  updateRecurringAction,
} from "@/app/(lifeos)/finance/actions";
import type { CategoryOption, FinType, RecurringRow } from "./types";
import { ACCOUNTS, paiseToInput, sanitizeAmountInput } from "./utils";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";

const FREQUENCIES = [
  { value: "monthly", label: "Monthly" },
  { value: "weekly", label: "Weekly" },
  { value: "daily", label: "Daily" },
  { value: "yearly", label: "Yearly" },
] as const;

type Frequency = (typeof FREQUENCIES)[number]["value"];

type RecurringFormValues = {
  name: string;
  type: FinType;
  amount: string;
  categoryId: string;
  frequency: Frequency;
  dayOfMonth: string;
  startDate: string;
  endDate: string;
  account: string;
  note: string;
  active: boolean;
};

function initialValues(item: RecurringRow | undefined, today: string): RecurringFormValues {
  if (!item) {
    return {
      name: "",
      type: "expense",
      amount: "",
      categoryId: "",
      frequency: "monthly",
      dayOfMonth: String(Number(today.slice(8, 10))),
      startDate: today,
      endDate: "",
      account: "UPI",
      note: "",
      active: true,
    };
  }
  return {
    name: item.name,
    type: item.type,
    amount: paiseToInput(item.amountPaise),
    categoryId: item.categoryId ?? "",
    frequency: item.frequency,
    dayOfMonth: String(item.dayOfMonth ?? Number(item.startDate.slice(8, 10))),
    startDate: item.startDate,
    endDate: item.endDate ?? "",
    account: item.account ?? "UPI",
    note: item.note ?? "",
    active: item.active,
  };
}

function RecurringForm({
  item,
  categories,
  today,
  onDone,
  onCancel,
}: {
  item?: RecurringRow;
  categories: CategoryOption[];
  today: string;
  onDone: (message: string) => void;
  onCancel?: () => void;
}) {
  const [values, setValues] = React.useState<RecurringFormValues>(() => initialValues(item, today));
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const typeCategories = categories.filter((category) => category.type === values.type);

  function set<K extends keyof RecurringFormValues>(key: K, value: RecurringFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!values.name.trim()) {
      setError("Name is required.");
      return;
    }
    const amountPaise = parseRupeesToPaise(values.amount);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    const dayOfMonth =
      values.frequency === "monthly"
        ? Math.min(31, Math.max(1, Number(values.dayOfMonth) || 1))
        : null;
    const payload = {
      name: values.name.trim(),
      type: values.type,
      amountPaise,
      categoryId: values.categoryId || null,
      frequency: values.frequency,
      dayOfMonth,
      startDate: values.startDate,
      endDate: values.endDate || null,
      account: values.account || null,
      note: values.note.trim() || null,
      active: values.active,
    };
    setPending(true);
    setError(null);
    const result = item
      ? await updateRecurringAction(item.id, payload)
      : await createRecurringAction(payload);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!item) {
      setValues(initialValues(undefined, today));
    }
    onDone(result.message ?? (item ? "Saved." : "Added."));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`rec-name-${item?.id ?? "new"}`}>Name</Label>
          <Input
            id={`rec-name-${item?.id ?? "new"}`}
            value={values.name}
            onChange={(event) => set("name", event.target.value)}
            placeholder="e.g. Rent, Netflix, SIP"
            maxLength={80}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`rec-type-${item?.id ?? "new"}`}>Type</Label>
          <NativeSelect
            id={`rec-type-${item?.id ?? "new"}`}
            value={values.type}
            onChange={(event) => {
              set("type", event.target.value as FinType);
              set("categoryId", "");
            }}
            disabled={pending}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`rec-amount-${item?.id ?? "new"}`}>Amount (₹)</Label>
          <Input
            id={`rec-amount-${item?.id ?? "new"}`}
            value={values.amount}
            onChange={(event) => set("amount", sanitizeAmountInput(event.target.value))}
            inputMode="decimal"
            placeholder="0"
            required
            disabled={pending}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`rec-category-${item?.id ?? "new"}`}>Category</Label>
          <NativeSelect
            id={`rec-category-${item?.id ?? "new"}`}
            value={values.categoryId}
            onChange={(event) => set("categoryId", event.target.value)}
            disabled={pending}
          >
            <option value="">Uncategorized</option>
            {typeCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`rec-frequency-${item?.id ?? "new"}`}>Frequency</Label>
          <NativeSelect
            id={`rec-frequency-${item?.id ?? "new"}`}
            value={values.frequency}
            onChange={(event) => set("frequency", event.target.value as Frequency)}
            disabled={pending}
          >
            {FREQUENCIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        {values.frequency === "monthly" ? (
          <div className="space-y-1.5">
            <Label htmlFor={`rec-day-${item?.id ?? "new"}`}>Day of month</Label>
            <Input
              id={`rec-day-${item?.id ?? "new"}`}
              type="number"
              min={1}
              max={31}
              inputMode="numeric"
              value={values.dayOfMonth}
              onChange={(event) => set("dayOfMonth", event.target.value)}
              disabled={pending}
            />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor={`rec-account-${item?.id ?? "new"}`}>Account</Label>
          <NativeSelect
            id={`rec-account-${item?.id ?? "new"}`}
            value={values.account}
            onChange={(event) => set("account", event.target.value)}
            disabled={pending}
          >
            <option value="">None</option>
            {ACCOUNTS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`rec-start-${item?.id ?? "new"}`}>Starts</Label>
          <Input
            id={`rec-start-${item?.id ?? "new"}`}
            type="date"
            value={values.startDate}
            onChange={(event) => set("startDate", event.target.value)}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`rec-end-${item?.id ?? "new"}`}>Ends (optional)</Label>
          <Input
            id={`rec-end-${item?.id ?? "new"}`}
            type="date"
            value={values.endDate}
            onChange={(event) => set("endDate", event.target.value)}
            disabled={pending}
          />
        </div>
        <div className="col-span-2 space-y-1.5 md:col-span-2">
          <Label htmlFor={`rec-note-${item?.id ?? "new"}`}>Note</Label>
          <Input
            id={`rec-note-${item?.id ?? "new"}`}
            value={values.note}
            onChange={(event) => set("note", event.target.value)}
            placeholder="Shown on generated transactions"
            maxLength={200}
            disabled={pending}
          />
        </div>
        <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-text md:min-h-8">
          <input
            type="checkbox"
            checked={values.active}
            onChange={(event) => set("active", event.target.checked)}
            disabled={pending}
            className="h-4 w-4 rounded border-border"
            style={{ accentColor: "var(--accent)" }}
          />
          Active — generate due transactions
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? (
          <span role="alert" className="mr-auto text-[12px] text-danger">
            {error}
          </span>
        ) : null}
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" disabled={pending}>
          {item ? (
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          {pending ? "Saving…" : item ? "Save" : "Add recurring"}
        </Button>
      </div>
    </form>
  );
}

function scheduleLabel(rule: RecurringRow): string {
  if (rule.frequency === "daily") return "Every day";
  if (rule.frequency === "weekly") return `Every week · ${formatWeekday(rule.startDate, "short")}`;
  if (rule.frequency === "yearly") {
    return `Every year · ${formatDate(rule.startDate).replace(/\s\d{4}$/, "")}`;
  }
  const day = rule.dayOfMonth ?? Number(rule.startDate.slice(8, 10));
  return `Monthly · day ${day}`;
}

function RecurringItem({
  rule,
  categories,
  today,
  onChanged,
}: {
  rule: RecurringRow;
  categories: CategoryOption[];
  today: string;
  onChanged: (message: string) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [active, setActive] = React.useState(rule.active);
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const Icon = resolveIcon(rule.categoryIcon);

  React.useEffect(() => {
    setActive(rule.active);
  }, [rule.active]);

  async function toggle(next: boolean) {
    setActive(next);
    setError(null);
    const result = await toggleRecurringAction(rule.id, next);
    if (!result.ok) {
      setActive(!next);
      setError(result.error);
      return;
    }
    onChanged(next ? "Resumed" : "Paused");
  }

  async function handleDelete() {
    const result = await deleteRecurringAction(rule.id);
    if (!result.ok) {
      setError(result.error);
      setConfirming(false);
      return;
    }
    onChanged("Recurring item deleted");
  }

  if (editing) {
    return (
      <li className="py-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-[13px] font-semibold text-text">Edit {rule.name}</h3>
        </div>
        <RecurringForm
          item={rule}
          categories={categories}
          today={today}
          onCancel={() => setEditing(false)}
          onDone={(message) => {
            setEditing(false);
            onChanged(message);
          }}
        />
      </li>
    );
  }

  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={active}
          aria-label={`${active ? "Pause" : "Resume"} ${rule.name}`}
          onClick={() => toggle(!active)}
          className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md md:h-8 md:w-8"
        >
          <span
            className="relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-150 ease-out"
            style={{ backgroundColor: active ? "var(--accent)" : "var(--bg-muted)" }}
          >
            <span
              className="inline-block h-4 w-4 rounded-full bg-bg shadow-sm transition-transform duration-150 ease-out"
              style={{ transform: active ? "translateX(18px)" : "translateX(2px)" }}
            />
          </span>
        </button>

        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-muted">
          <Icon
            className="h-4 w-4"
            strokeWidth={1.75}
            style={{ color: areaColorVar(rule.categoryColor ?? undefined) }}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={active ? "text-[13.5px] text-text" : "text-[13.5px] text-text-muted"}>
              {rule.name}
            </span>
            {!active ? <Badge>Paused</Badge> : null}
            {rule.categoryName ? (
              <span className="text-[12px] text-text-muted">{rule.categoryName}</span>
            ) : null}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-muted">
            <span className="inline-flex items-center gap-1">
              <Repeat className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              {scheduleLabel(rule)}
            </span>
            <span>
              From {formatDate(rule.startDate)}
              {rule.endDate ? ` to ${formatDate(rule.endDate)}` : ""}
            </span>
            {rule.account ? <span>· {rule.account}</span> : null}
          </p>
          <p className="mt-0.5 text-[12px] text-text-muted">
            {rule.lastRunDate
              ? `Last generated ${formatDate(rule.lastRunDate)}`
              : "Not generated yet — due entries appear on finance page load."}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1 md:flex-row md:items-center">
          <span
            className={
              rule.type === "income"
                ? "whitespace-nowrap text-[13px] font-medium tabular-nums text-success"
                : "whitespace-nowrap text-[13px] font-medium tabular-nums text-text"
            }
          >
            {rule.type === "income" ? "+" : "−"}
            {formatINR(rule.amountPaise)}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label={`Edit ${rule.name}`}
              onClick={() => setEditing(true)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Delete ${rule.name}`}
              onClick={() => setConfirming(true)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:h-8 md:w-8"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {confirming ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-12 text-[12px] text-text-muted">
          Delete {rule.name}? Already generated transactions are kept.
          <button type="button" onClick={handleDelete} className="font-medium text-danger hover:underline">
            Delete
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="text-text-muted hover:text-text"
          >
            Cancel
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-1 pl-12 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}

export function RecurringManager({
  recurring,
  categories,
  today,
}: {
  recurring: RecurringRow[];
  categories: CategoryOption[];
  today: string;
}) {
  const router = useRouter();
  const [newOpen, setNewOpen] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);

  function handleChanged(message: string) {
    setStatus(message);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-text">Scheduled items</h2>
          {recurring.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setNewOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Add recurring
            </Button>
          ) : null}
        </div>
        {status ? (
          <p role="status" className="mb-2 text-[12px] text-success">
            {status}
          </p>
        ) : null}
        {recurring.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title="No recurring items yet."
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => setNewOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Add recurring
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {recurring.map((rule) => (
              <RecurringItem
                key={rule.id}
                rule={rule}
                categories={categories}
                today={today}
                onChanged={handleChanged}
              />
            ))}
          </ul>
        )}
      </div>

      <ResponsiveSheet
        open={newOpen}
        onOpenChange={setNewOpen}
        title="New recurring item"
        description="Rent, SIPs and subscriptions generate automatically."
      >
        <RecurringForm
          categories={categories}
          today={today}
          onDone={(message) => {
            handleChanged(message);
            setNewOpen(false);
          }}
        />
      </ResponsiveSheet>
    </div>
  );
}
