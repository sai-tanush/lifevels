"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  ChevronRight,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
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
import { MoneyInput } from "./money-input";
import { paiseToInput, parseAmountToPaise } from "./utils";

function shortDate(date: string): string {
  return formatDate(date).replace(/\s\d{4}$/, "");
}

function withEntries(
  item: SavingsGoalProgressItem,
  entries: SavingsEntryItem[],
): SavingsGoalProgressItem {
  const savedPaise = entries.reduce((total, entry) => total + entry.amountPaise, 0);
  const remainingPaise = Math.max(0, item.goal.targetPaise - savedPaise);
  const pct =
    item.goal.targetPaise > 0 ? Math.min(100, (savedPaise / item.goal.targetPaise) * 100) : 0;
  return {
    ...item,
    entries,
    savedPaise,
    remainingPaise,
    pct: Math.round(pct * 10) / 10,
    entryCount: entries.length,
    lastEntryDate: entries[0]?.date ?? null,
  };
}

function AddGoalForm({ onDone }: { onDone?: () => void }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [target, setTarget] = React.useState("");
  const [deadline, setDeadline] = React.useState("");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    const targetPaise = parseAmountToPaise(target);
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
          <MoneyInput
            id="goal-target"
            value={target}
            onChange={setTarget}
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
  onRemoved: (entry: SavingsEntryItem) => void;
}) {
  return (
    <li className="flex items-center gap-2 py-1.5 text-[12.5px]">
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
        onClick={() => onRemoved(entry)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:h-8 md:w-8"
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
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
    const targetPaise = parseAmountToPaise(target);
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
        <MoneyInput
          aria-label="Target in rupees"
          value={target}
          onChange={setTarget}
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

function ContributionSheetForm({
  today,
  onSubmit,
  onDone,
  idPrefix,
}: {
  today: string;
  onSubmit: (input: {
    date: string;
    amountPaise: number;
    note: string | null;
  }) => Promise<boolean>;
  onDone: () => void;
  idPrefix: string;
}) {
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPaise = parseAmountToPaise(amount);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    setPending(true);
    setError(null);
    const ok = await onSubmit({ date, amountPaise, note: note.trim() || null });
    setPending(false);
    if (!ok) return;
    setAmount("");
    setNote("");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-amount`}>Amount (₹)</Label>
        <MoneyInput
          id={`${idPrefix}-amount`}
          value={amount}
          onChange={setAmount}
          placeholder="0"
          required
          autoFocus
          disabled={pending}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-date`}>Date</Label>
          <Input
            id={`${idPrefix}-date`}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-note`}>Note</Label>
          <Input
            id={`${idPrefix}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional"
            maxLength={200}
            disabled={pending}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Adding…" : "Add contribution"}
        </Button>
      </div>
    </form>
  );
}

function SavingsGoalCard({
  item,
  today,
  onChanged,
  onAddEntry,
  onRemoveEntry,
}: {
  item: SavingsGoalProgressItem;
  today: string;
  onChanged: (message: string) => void;
  onAddEntry: (
    goalId: string,
    input: { date: string; amountPaise: number; note: string | null },
  ) => Promise<boolean>;
  onRemoveEntry: (goalId: string, entry: SavingsEntryItem) => Promise<boolean>;
}) {
  const [editing, setEditing] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [showAllHistory, setShowAllHistory] = React.useState(false);

  const { goal } = item;
  const complete = item.remainingPaise === 0;
  const historyId = `savings-history-${goal.id}`;
  const historyCount = item.entryCount || item.entries.length;
  const visibleEntries = showAllHistory ? item.entries : item.entries.slice(0, 3);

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
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 px-2.5 md:h-8"
                onClick={() => setAddOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Add
              </Button>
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
            <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px]">
              {item.requiredMonthlyPaise !== null ? (
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-text-muted">Required</dt>
                  <dd className={complete ? "text-success" : "tabular-nums text-text"}>
                    {complete
                      ? "Done"
                      : item.requiredMonthlyPaise === 0
                        ? "₹0 / month"
                        : `${formatINR(item.requiredMonthlyPaise)}/mo`}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-baseline gap-1.5">
                <dt className="text-text-muted">Projected</dt>
                <dd className="tabular-nums text-text">
                  {item.projectedDate
                    ? formatDate(item.projectedDate)
                    : complete
                      ? "Reached"
                      : "Add a contribution"}
                </dd>
              </div>
              {!complete ? (
                <div className="flex items-baseline gap-1.5">
                  <dt className="text-text-muted">To go</dt>
                  <dd className="tabular-nums text-text">{formatINR(item.remainingPaise)}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          {historyCount > 0 ? (
            <div>
              <button
                type="button"
                aria-expanded={historyOpen}
                aria-controls={historyId}
                onClick={() => setHistoryOpen((open) => !open)}
                className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text md:min-h-8"
              >
                <ChevronRight
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150 ease-out",
                    historyOpen && "rotate-90",
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                History ({historyCount})
              </button>
              {historyOpen ? (
                <div id={historyId} className="mt-1">
                  <ul className="divide-y divide-border border-t border-border">
                    {visibleEntries.map((entry) => (
                      <ContributionRow
                        key={entry.id}
                        entry={entry}
                        onRemoved={(removed) => {
                          void onRemoveEntry(goal.id, removed);
                        }}
                      />
                    ))}
                  </ul>
                  {item.entries.length > 3 ? (
                    <button
                      type="button"
                      onClick={() => setShowAllHistory((value) => !value)}
                      className="mt-1 inline-flex min-h-11 items-center px-1 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text md:min-h-8"
                    >
                      {showAllHistory ? "Show latest 3" : `Show all ${item.entries.length}`}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      <ResponsiveSheet
        open={addOpen}
        onOpenChange={setAddOpen}
        title={`Add to ${goal.name}`}
        description="Log a contribution toward this goal."
      >
        <ContributionSheetForm
          today={today}
          idPrefix={`contribution-${goal.id}`}
          onDone={() => setAddOpen(false)}
          onSubmit={(input) => onAddEntry(goal.id, input)}
        />
      </ResponsiveSheet>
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
  const [localGoals, setLocalGoals] = React.useState(goals);
  const tempIdRef = React.useRef(0);

  React.useEffect(() => {
    setLocalGoals(goals);
  }, [goals]);

  function handleChanged(message: string) {
    show({ message });
    router.refresh();
  }

  async function handleAddEntry(
    goalId: string,
    input: { date: string; amountPaise: number; note: string | null },
  ): Promise<boolean> {
    const current = localGoals.find((item) => item.goal.id === goalId);
    if (!current) return false;
    const optimisticEntry: SavingsEntryItem = {
      id: `temp-${tempIdRef.current++}`,
      goalId,
      date: input.date,
      amountPaise: input.amountPaise,
      note: input.note,
    };
    const nextEntries = [optimisticEntry, ...current.entries].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    setLocalGoals((prev) =>
      prev.map((item) =>
        item.goal.id === goalId ? withEntries(item, nextEntries) : item,
      ),
    );
    let result: Awaited<ReturnType<typeof addSavingsEntryAction>>;
    try {
      result = await addSavingsEntryAction({
        goalId,
        date: input.date,
        amountPaise: input.amountPaise,
        note: input.note,
      });
    } catch {
      result = { ok: false, error: "Could not add the contribution." };
    }
    if (!result.ok) {
      setLocalGoals((prev) =>
        prev.map((item) => (item.goal.id === goalId ? current : item)),
      );
      show({ message: result.error, tone: "error" });
      return false;
    }
    show({ message: "Contribution added" });
    router.refresh();
    return true;
  }

  async function handleRemoveEntry(goalId: string, entry: SavingsEntryItem): Promise<boolean> {
    const current = localGoals.find((item) => item.goal.id === goalId);
    if (!current) return false;
    const nextEntries = current.entries.filter((item) => item.id !== entry.id);
    setLocalGoals((prev) =>
      prev.map((item) =>
        item.goal.id === goalId ? withEntries(item, nextEntries) : item,
      ),
    );
    let result: Awaited<ReturnType<typeof deleteSavingsEntryAction>>;
    try {
      result = await deleteSavingsEntryAction(entry.id);
    } catch {
      result = { ok: false, error: "Could not delete the contribution." };
    }
    if (!result.ok) {
      setLocalGoals((prev) =>
        prev.map((item) => (item.goal.id === goalId ? current : item)),
      );
      show({ message: result.error, tone: "error" });
      return false;
    }
    show({ message: "Contribution removed" });
    router.refresh();
    return true;
  }

  return (
    <div className="space-y-8">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-text">Your goals</h2>
          {localGoals.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setNewOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              New goal
            </Button>
          ) : null}
        </div>
        {localGoals.length === 0 ? (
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
            {localGoals.map((item) => (
              <SavingsGoalCard
                key={item.goal.id}
                item={item}
                today={today}
                onChanged={handleChanged}
                onAddEntry={handleAddEntry}
                onRemoveEntry={handleRemoveEntry}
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
        <AddGoalForm onDone={() => setNewOpen(false)} />
      </ResponsiveSheet>

      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
