"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Calendar, Check, Pencil, PiggyBank, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { formatDate } from "@/lib/dates";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import {
  addSavingsEntryAction,
  createSavingsGoalAction,
  deleteSavingsEntryAction,
  deleteSavingsGoalAction,
  updateSavingsGoalAction,
} from "@/app/(lifeos)/finance/actions";
import type { SavingsEntryItem, SavingsGoalProgressItem } from "./types";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Toast, useToast } from "./toast";
import { paiseToInput, sanitizeAmountInput } from "./utils";

function shortDate(date: string): string {
  return formatDate(date).replace(/\s\d{4}$/, "");
}

function AddGoalForm({ today, onDone }: { today: string; onDone?: () => void }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [target, setTarget] = React.useState("");
  const [deadline, setDeadline] = React.useState("");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  void today;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    const targetPaise = parseRupeesToPaise(target);
    if (targetPaise === null || targetPaise <= 0) {
      setError("Enter a valid target amount.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await createSavingsGoalAction({
      name: name.trim(),
      targetPaise,
      deadline: deadline || null,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setName("");
    setTarget("");
    setDeadline("");
    setNote("");
    router.refresh();
    onDone?.();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="goal-name">Goal name</Label>
          <Input
            id="goal-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Emergency fund, Japan trip"
            maxLength={80}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal-target">Target (₹)</Label>
          <Input
            id="goal-target"
            value={target}
            onChange={(event) => setTarget(sanitizeAmountInput(event.target.value))}
            inputMode="decimal"
            placeholder="0"
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal-deadline">Deadline</Label>
          <Input
            id="goal-deadline"
            type="date"
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            disabled={pending}
          />
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="goal-note">Note</Label>
          <Input
            id="goal-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional"
            maxLength={240}
            disabled={pending}
          />
        </div>
        <Button type="submit" disabled={pending} className="col-span-2">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Adding…" : "Add goal"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function ContributionRow({
  entry,
  onRemoved,
}: {
  entry: SavingsEntryItem;
  onRemoved: (message: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleDelete() {
    setPending(true);
    const result = await deleteSavingsEntryAction(entry.id);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onRemoved("Contribution removed");
  }

  return (
    <li className="flex items-center gap-2 py-1 text-[12.5px]">
      <span className="w-[52px] shrink-0 tabular-nums text-text-muted">
        {shortDate(entry.date)}
      </span>
      <span className="min-w-0 flex-1 truncate text-text-muted">{entry.note || "—"}</span>
      <span className="shrink-0 font-medium tabular-nums text-text">
        {formatINR(entry.amountPaise)}
      </span>
      <button
        type="button"
        aria-label={`Remove contribution of ${formatINR(entry.amountPaise)}`}
        onClick={handleDelete}
        disabled={pending}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger disabled:opacity-50 md:h-8 md:w-8"
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
      {error ? (
        <span role="alert" className="text-danger">
          {error}
        </span>
      ) : null}
    </li>
  );
}

function EditGoalForm({
  item,
  onCancel,
  onSaved,
}: {
  item: SavingsGoalProgressItem;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = React.useState(item.goal.name);
  const [target, setTarget] = React.useState(paiseToInput(item.goal.targetPaise));
  const [deadline, setDeadline] = React.useState(item.goal.deadline ?? "");
  const [note, setNote] = React.useState(item.goal.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    const targetPaise = parseRupeesToPaise(target);
    if (targetPaise === null || targetPaise <= 0) {
      setError("Enter a valid target amount.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await updateSavingsGoalAction(item.goal.id, {
      name: name.trim(),
      targetPaise,
      deadline: deadline || null,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved("Goal saved");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5 rounded-md bg-bg-subtle p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1.4fr)_140px_150px_minmax(0,1fr)] md:items-center">
        <Input
          aria-label="Goal name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="col-span-2 md:col-span-1"
          maxLength={80}
          required
        />
        <Input
          aria-label="Target in rupees"
          value={target}
          onChange={(event) => setTarget(sanitizeAmountInput(event.target.value))}
          inputMode="decimal"
          required
        />
        <Input
          aria-label="Deadline"
          type="date"
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
        />
        <Input
          aria-label="Note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Note"
          maxLength={240}
          className="col-span-2 md:col-span-1"
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? (
          <span role="alert" className="mr-auto text-[12px] text-danger">
            {error}
          </span>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function ContributionForm({
  goalId,
  today,
  onAdded,
}: {
  goalId: string;
  today: string;
  onAdded: (message: string) => void;
}) {
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPaise = parseRupeesToPaise(amount);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await addSavingsEntryAction({
      goalId,
      date,
      amountPaise,
      note: note.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setAmount("");
    setNote("");
    onAdded("Contribution added");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[120px_136px_minmax(0,1fr)_auto] md:items-center">
        <Input
          aria-label="Contribution amount in rupees"
          value={amount}
          onChange={(event) => setAmount(sanitizeAmountInput(event.target.value))}
          inputMode="decimal"
          placeholder="Amount ₹"
          required
          disabled={pending}
        />
        <Input
          aria-label="Contribution date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
          disabled={pending}
        />
        <Input
          aria-label="Contribution note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Note (optional)"
          maxLength={200}
          disabled={pending}
          className="col-span-2 md:col-span-1"
        />
        <Button type="submit" variant="outline" disabled={pending} className="col-span-2 md:col-span-1">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function SavingsGoalCard({
  item,
  today,
  onChanged,
}: {
  item: SavingsGoalProgressItem;
  today: string;
  onChanged: (message: string) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const { goal } = item;
  const complete = item.remainingPaise === 0;

  async function handleDelete() {
    setError(null);
    const result = await deleteSavingsGoalAction(goal.id);
    if (!result.ok) {
      setError(result.error);
      setConfirming(false);
      return;
    }
    onChanged("Goal deleted");
  }

  return (
    <li className="py-6 first:pt-0">
      {editing ? (
        <EditGoalForm
          item={item}
          onCancel={() => setEditing(false)}
          onSaved={(message) => {
            setEditing(false);
            onChanged(message);
          }}
        />
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-text">
                {goal.name}
              </h3>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-text-muted">
                {goal.deadline ? (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {formatDate(goal.deadline)}
                  </span>
                ) : (
                  <span>No deadline</span>
                )}
                {goal.note ? <span>· {goal.note}</span> : null}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                aria-label={`Edit ${goal.name}`}
                onClick={() => setEditing(true)}
                className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${goal.name}`}
                onClick={() => setConfirming(true)}
                className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:h-8 md:w-8"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {confirming ? (
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
              Delete {goal.name} and its contributions?
              <button
                type="button"
                onClick={handleDelete}
                className="font-medium text-danger hover:underline"
              >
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
            <p role="alert" className="text-[12px] text-danger">
              {error}
            </p>
          ) : null}

          <div>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[12px] tabular-nums">
              <span className="text-text">
                {formatINR(item.savedPaise)}{" "}
                <span className="text-text-muted">of {formatINR(goal.targetPaise)}</span>
              </span>
              <span className={complete ? "text-success" : "text-text-muted"}>
                {Math.round(item.pct)}%{complete ? " · reached" : ""}
              </span>
            </div>
            <ProgressBar
              value={Math.min(item.savedPaise, goal.targetPaise)}
              max={goal.targetPaise}
              hideLabel
              label={`${goal.name} progress`}
              color={complete ? "var(--success)" : "var(--accent)"}
            />
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-text-muted">
              <span>
                {complete
                  ? "Goal complete."
                  : `${formatINR(item.remainingPaise)} to go`}
              </span>
              {item.requiredMonthlyPaise !== null ? (
                <span className={complete ? "text-success" : "text-text"}>
                  {item.requiredMonthlyPaise === 0
                    ? "Nothing more needed this month"
                    : `${formatINR(item.requiredMonthlyPaise)}/month needed to hit the deadline`}
                </span>
              ) : null}
              {item.projectedDate ? (
                <span>Projected {formatDate(item.projectedDate)}</span>
              ) : !complete ? (
                <span>Add a contribution to project completion</span>
              ) : null}
            </p>
          </div>

          <ContributionForm
            goalId={goal.id}
            today={today}
            onAdded={(message) => {
              onChanged(message);
            }}
          />

          {item.entries.length > 0 ? (
            <div>
              <ul className="divide-y divide-border border-t border-border">
                {item.entries.slice(0, 6).map((entry) => (
                  <ContributionRow key={entry.id} entry={entry} onRemoved={onChanged} />
                ))}
              </ul>
              {item.entries.length > 6 ? (
                <p className="mt-1 text-[12px] text-text-muted">
                  Showing latest 6 of {item.entries.length} contributions.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}

export function SavingsManager({
  goals,
  today,
}: {
  goals: SavingsGoalProgressItem[];
  today: string;
}) {
  const router = useRouter();
  const { toast, show, dismiss } = useToast();
  const [newOpen, setNewOpen] = React.useState(false);

  function handleChanged(message: string) {
    show({ message });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-text">Your goals</h2>
          {goals.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setNewOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              New goal
            </Button>
          ) : null}
        </div>
        {goals.length === 0 ? (
          <EmptyState
            icon={PiggyBank}
            title="No savings goals yet."
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => setNewOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                New goal
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {goals.map((item) => (
              <SavingsGoalCard
                key={item.goal.id}
                item={item}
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
        title="New savings goal"
        description="Set a target and track contributions toward it."
      >
        <AddGoalForm today={today} onDone={() => setNewOpen(false)} />
      </ResponsiveSheet>

      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
