"use client";

import * as React from "react";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { saveJournalAction, saveReflectionAction } from "@/app/(lifeos)/daily/actions";

const SCALE = [1, 2, 3, 4, 5];

export function ReflectionPanel({
  date,
  mood: initialMood,
  energy: initialEnergy,
}: {
  date: string;
  mood: number | null;
  energy: number | null;
}) {
  const [state, setState] = React.useState<{ mood: number | null; energy: number | null }>({
    mood: initialMood,
    energy: initialEnergy,
  });
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const save = (next: { mood: number | null; energy: number | null }) => {
    const previous = state;
    setState(next);
    setError(null);
    startTransition(async () => {
      const result = await saveReflectionAction(date, next.mood, next.energy);
      if (result?.error) {
        setState(previous);
        setError(result.error);
      }
    });
  };

  const row = (
    label: string,
    key: "mood" | "energy",
    current: number | null,
    ariaPrefix: string,
  ) => (
    <div className="w-full max-w-[420px]">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-medium text-text">{label}</span>
        {pending ? <span className="text-[12px] text-text-muted">Saving…</span> : null}
      </div>
      <div
        role="group"
        aria-label={label}
        className="flex items-center gap-1 rounded-md bg-bg-muted p-1"
      >
        {SCALE.map((value) => {
          const selected = current === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              aria-label={`${ariaPrefix} ${value} of 5`}
              onClick={() =>
                save({
                  ...state,
                  [key]: selected ? null : value,
                })
              }
              className={cn(
                "h-11 min-w-0 flex-1 rounded-[4px] text-[13px] font-medium tabular-nums transition-colors duration-150 ease-out",
                selected ? "bg-accent-solid text-on-accent" : "text-text-muted hover:bg-bg hover:text-text",
              )}
            >
              {value}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex items-center justify-between px-0.5 text-[11px] text-text-muted">
        <span>Low</span>
        <span>High</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {row("Mood", "mood", state.mood, "Mood")}
      {row("Energy", "energy", state.energy, "Energy")}
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type JournalStatus = "idle" | "dirty" | "saving" | "saved" | "error";

function statusLabel(status: JournalStatus): string | null {
  if (status === "dirty") return "Unsaved changes";
  if (status === "saving") return "Saving…";
  if (status === "saved") return "Saved";
  return null;
}

export function JournalEditor({ date, initialJournal }: { date: string; initialJournal: string }) {
  const [value, setValue] = React.useState(initialJournal);
  const [status, setStatus] = React.useState<JournalStatus>("idle");
  const [error, setError] = React.useState<string | null>(null);
  const lastSaved = React.useRef(initialJournal);
  const requestId = React.useRef(0);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (value === lastSaved.current) return;
    const id = ++requestId.current;
    setStatus("dirty");
    setError(null);
    timerRef.current = setTimeout(async () => {
      setStatus("saving");
      const result = await saveJournalAction(date, value);
      if (id !== requestId.current) return;
      if (result?.error) {
        setStatus("error");
        setError(result.error);
        return;
      }
      lastSaved.current = value;
      setStatus("saved");
    }, 800);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [value, date]);

  const label = statusLabel(status);

  return (
    <div>
      <Textarea
        value={value}
        onChange={(event) => setValue(event.target.value)}
        rows={10}
        maxLength={20000}
        placeholder="How did the day go?"
        aria-label={`Journal for ${date}`}
        className="min-h-[220px] resize-y leading-relaxed"
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="text-text-muted">Markdown supported.</span>
        <span
          role={error ? "alert" : "status"}
          className={cn(error ? "text-danger" : "text-text-muted")}
        >
          {error ?? label ?? ""}
        </span>
      </div>
    </div>
  );
}
