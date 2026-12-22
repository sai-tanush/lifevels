"use client";

import * as React from "react";
import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/lifeos/empty-state";
import { useToast } from "@/components/lifeos/toast";
import {
  addWinAction,
  deleteWinAction,
  logTrackerAction,
  saveTop3Action,
} from "@/app/(lifeos)/daily/actions";

function normalizeTop3(values: string[]): string[] {
  return [values[0] ?? "", values[1] ?? "", values[2] ?? ""];
}

export function Top3Editor({ date, initialItems }: { date: string; initialItems: string[] }) {
  const serverItems = React.useMemo(() => normalizeTop3(initialItems), [initialItems]);
  const [items, setItems] = React.useState<string[]>(() => normalizeTop3(initialItems));
  const [optimisticItems, setOptimisticItems] = React.useOptimistic(
    serverItems,
    (_current, next: string[]) => next,
  );
  const [editingIndex, setEditingIndex] = React.useState<number | null>(null);
  const [done, setDone] = React.useState<boolean[]>([false, false, false]);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"idle" | "saving" | "saved">("idle");
  const toast = useToast();
  const itemsRef = React.useRef<string[]>(normalizeTop3(initialItems));
  const savedItemsRef = React.useRef<string[]>(normalizeTop3(initialItems));
  const lastSaved = React.useRef(JSON.stringify(normalizeTop3(initialItems)));
  const storageKey = `planner:top3-done:${date}`;
  const [, startTransition] = React.useTransition();

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setDone([Boolean(parsed[0]), Boolean(parsed[1]), Boolean(parsed[2])]);
      }
    } catch {
      // ignore unavailable storage
    }
  }, [storageKey]);

  const update = (index: number, value: string) => {
    setItems((current) => {
      const next = current.map((item, i) => (i === index ? value : item));
      itemsRef.current = next;
      return next;
    });
    if (!value.trim()) {
      setDone((current) => {
        if (!current[index]) return current;
        const next = current.map((flag, i) => (i === index ? false : flag));
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore unavailable storage
        }
        return next;
      });
    }
  };

  const toggleDone = (index: number) => {
    setDone((current) => {
      const next = current.map((flag, i) => (i === index ? !flag : flag));
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore unavailable storage
      }
      return next;
    });
  };

  const save = () => {
    const nextItems = itemsRef.current;
    const signature = JSON.stringify(nextItems);
    if (signature === lastSaved.current) return;
    const previous = savedItemsRef.current;
    setError(null);
    setStatus("saving");
    startTransition(async () => {
      setOptimisticItems(nextItems);
      const result = await saveTop3Action(date, nextItems);
      if (result?.error) {
        lastSaved.current = JSON.stringify(previous);
        savedItemsRef.current = previous;
        itemsRef.current = previous;
        setItems(previous);
        setError(result.error);
        setStatus("idle");
        toast.error(result.error);
        return;
      }
      lastSaved.current = signature;
      savedItemsRef.current = nextItems;
      setStatus("saved");
    });
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="space-y-1"
    >
      {items.map((item, index) => {
        const displayItem = editingIndex === index ? item : (optimisticItems[index] ?? item);
        return (
          <div
            key={index}
            className="flex items-center gap-2.5 rounded-md px-1 py-0.5 transition-colors duration-150 ease-out hover:bg-bg-subtle focus-within:bg-bg-subtle"
          >
            <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-text-muted">
              {String(index + 1).padStart(2, "0")}
            </span>
            <button
              type="button"
              role="checkbox"
              aria-checked={done[index]}
              aria-label={
                done[index]
                  ? `Mark priority ${index + 1} not done`
                  : `Mark priority ${index + 1} done`
              }
              disabled={!displayItem.trim()}
              onClick={() => toggleDone(index)}
              className={cn(
                "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-bg transition-colors duration-150 ease-out after:absolute after:-inset-3 after:content-[''] disabled:opacity-40",
                done[index]
                  ? "border-accent bg-accent-solid text-on-accent"
                  : "border-text-muted/50 hover:border-text-muted",
              )}
            >
              {done[index] ? (
                <Check className="check-pop h-3 w-3" strokeWidth={3} aria-hidden="true" />
              ) : null}
            </button>
            <Input
              value={displayItem}
              onFocus={() => setEditingIndex(index)}
              onChange={(event) => update(index, event.target.value)}
              onBlur={() => {
                save();
                setEditingIndex(null);
              }}
              aria-label={`Top 3 priority ${index + 1}`}
              placeholder={
                index === 0 ? "First priority" : index === 1 ? "Second priority" : "Third priority"
              }
              maxLength={200}
              enterKeyHint="done"
              className={cn(
                "border-transparent bg-transparent px-2 hover:border-border focus-visible:border-accent focus-visible:bg-bg",
                done[index] && "text-text-muted line-through",
              )}
            />
          </div>
        );
      })}
      <div className="flex min-h-4 flex-wrap items-center gap-2 pl-[30px] text-[12px]">
        {error ? (
          <span role="alert" className="text-danger">
            {error}
          </span>
        ) : null}
        {status === "saving" ? <span className="text-text-muted">Saving…</span> : null}
        {status === "saved" ? <span className="text-text-muted">Saved</span> : null}
      </div>
    </form>
  );
}

export type HabitCheckinItem = {
  id: string;
  name: string;
  kind: "bool" | "count";
  unit: string;
  targetValue: number | null;
  value: number;
};

export function HabitCheckins({ date, items }: { date: string; items: HabitCheckinItem[] }) {
  const serverValues = React.useMemo(
    () => Object.fromEntries(items.map((item) => [item.id, item.value])) as Record<string, number>,
    [items],
  );
  const [values, setOptimisticValue] = React.useOptimistic<
    Record<string, number>,
    { id: string; value: number }
  >(serverValues, (current, patch) => ({ ...current, [patch.id]: patch.value }));
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const toast = useToast();
  const [, startTransition] = React.useTransition();

  const clearDraft = (id: string) => {
    setDrafts((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const save = (item: HabitCheckinItem, rawNext: number) => {
    const next = Math.max(0, Math.round(rawNext * 100) / 100);
    const previous = values[item.id] ?? 0;
    clearDraft(item.id);
    if (next === previous) return;
    setErrors((current) => ({ ...current, [item.id]: "" }));
    startTransition(async () => {
      setOptimisticValue({ id: item.id, value: next });
      const result = await logTrackerAction({ trackerId: item.id, date, value: next });
      if (result?.error) {
        setErrors((current) => ({ ...current, [item.id]: result.error ?? "" }));
        toast.error(result.error);
      }
    });
  };

  return (
    <ul>
      {items.map((item) => {
        const value = values[item.id] ?? 0;
        const draft = drafts[item.id];
        const error = errors[item.id];
        const targetHint =
          item.kind === "count" && item.targetValue
            ? `Target ${item.targetValue}${item.unit ? ` ${item.unit}` : ""}`
            : item.unit
              ? item.unit
              : null;

        if (item.kind === "bool") {
          const active = value > 0;
          return (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 border-b border-border py-2.5 transition-colors duration-150 ease-out last:border-b-0"
            >
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  aria-label={active ? `Undo ${item.name} for this day` : `Mark ${item.name} done`}
                  onClick={() => save(item, active ? 0 : 1)}
                  className={cn(
                    "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-bg transition-colors duration-150 ease-out after:absolute after:-inset-3 after:content-['']",
                    active
                      ? "border-accent bg-accent-solid text-on-accent"
                      : "border-text-muted/50 hover:border-text-muted",
                  )}
                >
                  {active ? (
                    <Check className="check-pop h-3 w-3" strokeWidth={3} aria-hidden="true" />
                  ) : null}
                </button>
                <div className="min-w-0">
                  <p
                    className={cn(
                      "text-[14px] leading-snug",
                      active ? "text-text-muted line-through" : "text-text",
                    )}
                  >
                    {item.name}
                  </p>
                  <p className="text-[12px] text-text-muted">
                    {active ? "Done today" : "Not logged yet"}
                  </p>
                  {error ? (
                    <p role="alert" className="text-[12px] text-danger">
                      {error}
                    </p>
                  ) : null}
                </div>
              </div>
            </li>
          );
        }

        return (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-2.5 last:border-b-0"
          >
            <div className="min-w-0">
              <p className="text-[14px] leading-snug text-text">{item.name}</p>
              <p className="text-[12px] text-text-muted">
                {targetHint ?? "Count"}
                {value > 0 && item.unit ? ` · logged ${value} ${item.unit}` : ""}
              </p>
              {error ? (
                <p role="alert" className="text-[12px] text-danger">
                  {error}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Decrease ${item.name}`}
                onClick={() => save(item, Math.max(0, value - 1))}
                className="flex h-11 w-11 items-center justify-center rounded-md border border-border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-9 lg:w-9"
              >
                <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={draft ?? (value === 0 ? "0" : String(value))}
                aria-label={`${item.name} value`}
                onChange={(event) => {
                  const raw = event.target.value;
                  setDrafts((current) => ({ ...current, [item.id]: raw }));
                }}
                onBlur={(event) => save(item, Number(event.target.value) || 0)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="h-11 w-[76px] px-2 text-center tabular-nums lg:h-9"
              />
              <button
                type="button"
                aria-label={`Increase ${item.name}`}
                onClick={() => save(item, value + 1)}
                className="flex h-11 w-11 items-center justify-center rounded-md border border-border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-9 lg:w-9"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type WinLite = { id: string; text: string };

export function WinsPanel({ date, initialWins }: { date: string; initialWins: WinLite[] }) {
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const toast = useToast();
  const [wins, applyOptimisticWins] = React.useOptimistic<
    WinLite[],
    { type: "add"; win: WinLite } | { type: "remove"; id: string }
  >(initialWins, (current, action) => {
    if (action.type === "add") return [action.win, ...current];
    return current.filter((win) => win.id !== action.id);
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (!text || pending) return;
    setError(null);
    setValue("");
    startTransition(async () => {
      applyOptimisticWins({
        type: "add",
        win: { id: `optimistic-win-${Date.now()}`, text },
      });
      const result = await addWinAction({ date, text });
      if ("error" in result) {
        setValue(text);
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  const remove = (id: string) => {
    const win = wins.find((item) => item.id === id);
    setError(null);
    startTransition(async () => {
      applyOptimisticWins({ type: "remove", id });
      const result = await deleteWinAction(id);
      if (result?.error) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      if (win) {
        toast.undo("Win removed.", () => {
          startTransition(async () => {
            applyOptimisticWins({
              type: "add",
              win: { id: `optimistic-win-${Date.now()}`, text: win.text },
            });
            const restored = await addWinAction({ date, text: win.text });
            if ("error" in restored) toast.error(restored.error);
          });
        });
      }
    });
  };

  const hasInput = value.trim().length > 0;

  return (
    <div>
      <form onSubmit={submit} className="flex items-center gap-2">
        <Input
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          placeholder="Add a win…"
          aria-label="Add a win"
          maxLength={300}
          disabled={pending}
        />
        <Button
          type="submit"
          variant={hasInput ? "default" : "outline"}
          size="default"
          disabled={pending || !hasInput}
        >
          {pending ? "Adding…" : "Add"}
        </Button>
      </form>
      {error ? (
        <p role="alert" className="mt-1 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      {wins.length === 0 ? (
        <EmptyState title="No wins yet." className="mt-3" />
      ) : (
        <ul className="mt-3">
          {wins.map((win) => (
            <li
              key={win.id}
              className="motion-row motion-row-enter grid grid-rows-[1fr] border-b border-border last:border-b-0"
            >
              <div className="min-h-0 overflow-hidden">
                <div className="group flex items-start justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-success"
                      aria-hidden="true"
                    />
                    <span className="text-[14px] leading-snug text-text">{win.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(win.id)}
                    aria-label={`Remove win: ${win.text}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-danger lg:h-8 lg:w-8 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
