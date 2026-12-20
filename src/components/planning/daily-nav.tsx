"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, relativeDayLabel, todayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { quickAddTaskAction } from "@/app/(lifeos)/tasks/actions";
import { addWinAction } from "@/app/(lifeos)/daily/actions";

const navButtonClass =
  "inline-flex h-11 w-11 items-center justify-center rounded-md border border-border bg-bg text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-8 md:w-8";

export function DateNav({ date }: { date: string }) {
  const router = useRouter();
  const today = todayISO();
  const prev = addDays(date, -1);
  const next = addDays(date, 1);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Link href={`/daily/${prev}`} aria-label="Previous day" className={navButtonClass}>
        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </Link>
      <Input
        type="date"
        value={date}
        aria-label="Pick a date"
        onChange={(event) => {
          const nextDate = event.target.value;
          if (nextDate) router.push(`/daily/${nextDate}`);
        }}
        className="h-11 w-[152px] px-2 text-[13px] md:h-8"
      />
      <Link href={`/daily/${next}`} aria-label="Next day" className={navButtonClass}>
        <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </Link>
      {date !== today ? (
        <Link
          href={`/daily/${today}`}
          className="inline-flex h-11 items-center rounded-md px-2 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text md:h-8"
        >
          Today
        </Link>
      ) : null}
    </div>
  );
}

export function DailyQuickAdd({ date }: { date: string }) {
  const [mode, setMode] = React.useState<"task" | "win">("task");
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (!text || pending) return;
    setError(null);
    setStatus(null);
    startTransition(async () => {
      const result =
        mode === "task"
          ? await quickAddTaskAction({ title: text, dueDate: date })
          : await addWinAction({ date, text });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setValue("");
      setStatus(mode === "task" ? "Task added." : "Win added.");
    });
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Quick add type"
          className="flex items-center gap-0.5 rounded-md bg-bg-muted p-0.5"
        >
          {(
            [
              { value: "task", label: "Task" },
              { value: "win", label: "Win" },
            ] as const
          ).map((option) => {
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setMode(option.value);
                  setError(null);
                  setStatus(null);
                }}
                className={cn(
                  "h-10 rounded-[4px] px-3 text-[12px] font-medium transition-colors duration-150 ease-out md:h-8",
                  active
                    ? "bg-bg text-text shadow-none"
                    : "text-text-muted hover:text-text",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <div className="relative min-w-[200px] flex-1">
          <Plus
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setStatus(null);
              setError(null);
            }}
            placeholder={mode === "task" ? "Quick add a task for this day" : "Quick add a win"}
            aria-label={mode === "task" ? "Quick add task" : "Quick add win"}
            className="pl-9 pr-24"
            maxLength={mode === "win" ? 300 : 200}
            disabled={pending}
          />
          {mode === "task" ? (
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] tabular-nums text-text-muted">
              {relativeDayLabel(date)}
            </span>
          ) : null}
        </div>
        <Button type="submit" size="default" disabled={pending || value.trim().length === 0}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      {status ? (
        <p role="status" className="mt-1 text-[12px] text-success">
          {status}
        </p>
      ) : null}
    </form>
  );
}
