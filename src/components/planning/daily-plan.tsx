"use client";

import * as React from "react";
import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  addWinAction,
  deleteWinAction,
  logTrackerAction,
  saveTop3Action,
} from "@/app/(lifeos)/daily/actions";

export function Top3Editor({
  date,
  initialItems,
}: {
  date: string;
  initialItems: string[];
}) {
  const [items, setItems] = React.useState<string[]>(() => [
    initialItems[0] ?? "",
    initialItems[1] ?? "",
    initialItems[2] ?? "",
  ]);
  const [done, setDone] = React.useState<boolean[]>([false, false, false]);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"idle" | "saving" | "saved">("idle");
  const lastSaved = React.useRef(JSON.stringify(items));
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
    setItems((current) => current.map((item, i) => (i === index ? value : item)));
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
    const signature = JSON.stringify(items);
    if (signature === lastSaved.current) return;
    setError(null);
    setStatus("saving");
    startTransition(async () => {
      const result = await saveTop3Action(date, items);
      if (result?.error) {
        setError(result.error);
        setStatus("idle");
        return;
      }
      lastSaved.current = signature;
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
      {items.map((item, index) => (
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
            disabled={!item.trim()}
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
            value={item}
            onChange={(event) => update(index, event.target.value)}
            onBlur={save}
            aria-label={`Top 3 priority ${index + 1}`}
            placeholder={
              index === 0
                ? "First priority"
                : index === 1
                  ? "Second priority"
                  : "Third priority"
            }
            maxLength={200}
            enterKeyHint="done"
            className={cn(
              "border-transparent bg-transparent px-2 hover:border-border focus-visible:border-accent focus-visible:bg-bg",
              done[index] && "text-text-muted line-through",
            )}
          />
        </div>
      ))}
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

export function HabitCheckins({
  date,
  items,
}: {
  date: string;
  items: HabitCheckinItem[];
}) {
  const [values, setValues] = React.useState<Record<string, number>>(() =>
    Object.fromEntries(items.map((item) => [item.id, item.value])),
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [, startTransition] = React.useTransition();

  const save = (item: HabitCheckinItem, rawNext: number) => {
    const next = Math.max(0, Math.round(rawNext * 100) / 100);
    const previous = values[item.id] ?? 0;
    if (next === previous) return;
    setValues((current) => ({ ...current, [item.id]: next }));
    setErrors((current) => ({ ...current, [item.id]: "" }));
    startTransition(async () => {
      const result = await logTrackerAction({ trackerId: item.id, date, value: next });
      if (result?.error) {
        setValues((current) => ({ ...current, [item.id]: previous }));
        setErrors((current) => ({ ...current, [item.id]: result.error ?? "" }));
      }
    });
  };

  return (
    <ul>
      {items.map((item) => {
        const value = values[item.id] ?? 0;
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
                className="flex h-11 w-11 items-center justify-center rounded-md border border-border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-9 md:w-9"
              >
                <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={value === 0 ? "0" : String(value)}
                aria-label={`${item.name} value`}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setValues((current) => ({
                    ...current,
                    [item.id]: Number.isFinite(next) ? Math.max(0, next) : 0,
                  }));
                }}
                onBlur={(event) => save(item, Number(event.target.value) || 0)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="h-11 w-[76px] px-2 text-center tabular-nums md:h-9"
              />
              <button
                type="button"
                aria-label={`Increase ${item.name}`}
                onClick={() => save(item, value + 1)}
                className="flex h-11 w-11 items-center justify-center rounded-md border border-border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-9 md:w-9"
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
  const [extra, setExtra] = React.useState<WinLite[]>([]);
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const [removing, setRemoving] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const wins = [...extra.filter((win) => !initialWins.some((item) => item.id === win.id)), ...initialWins]
    .filter((win) => !hidden.has(win.id));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (!text || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await addWinAction({ date, text });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setValue("");
      setExtra((current) => [{ id: result.id, text: result.text }, ...current]);
    });
  };

  const remove = (id: string) => {
    setError(null);
    setRemoving((current) => new Set(current).add(id));
    startTransition(async () => {
      const result = await deleteWinAction(id);
      if (result?.error) {
        setRemoving((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
        setError(result.error);
        return;
      }
      window.setTimeout(() => {
        setHidden((current) => new Set(current).add(id));
        setRemoving((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, 200);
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
        <p className="mt-4 text-[13px] text-text-muted">No wins yet.</p>
      ) : (
        <ul className="mt-3">
          {wins.map((win) => (
            <li
              key={win.id}
              className={cn(
                "motion-row motion-row-enter grid grid-rows-[1fr] border-b border-border last:border-b-0",
                removing.has(win.id) && "grid-rows-[0fr] opacity-0",
              )}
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
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-danger md:h-8 md:w-8 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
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
