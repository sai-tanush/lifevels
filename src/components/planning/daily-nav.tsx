"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, formatDayMonthWithWeekday, relativeDayLabel, todayISO } from "@/lib/dates";
import { parseQuickTaskInput } from "@/lib/task-quick-add";
import { cn } from "@/lib/utils";
import { quickAddTaskAction } from "@/app/(lifeos)/tasks/actions";
import { addWinAction } from "@/app/(lifeos)/daily/actions";
import { FOCUS_QUICK_ADD_EVENT } from "@/components/lifeos/shortcuts";
import { useViewTransitionNavigate } from "@/components/lifeos/view-transition";

const navButtonClass =
  "inline-flex h-11 w-11 items-center justify-center rounded-md border border-border bg-bg text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-8 lg:w-8";

export function DateNav({
  date,
  today = todayISO(),
  className,
}: {
  date: string;
  today?: string;
  className?: string;
}) {
  const navigate = useViewTransitionNavigate();
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    try {
      if (typeof input.showPicker === "function") input.showPicker();
      else input.click();
    } catch {
      input.click();
    }
  };

  return (
    <div className={cn("flex flex-nowrap items-center gap-1.5", className)}>
      <Link href={`/daily/${prev}`} aria-label="Previous day" className={navButtonClass}>
        <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </Link>
      <button
        type="button"
        onClick={openPicker}
        className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-bg px-2.5 text-[13px] font-medium tabular-nums text-text transition-colors duration-150 ease-out hover:bg-bg-subtle lg:h-8"
      >
        <CalendarDays className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
        {formatDayMonthWithWeekday(date)}
      </button>
      <input
        ref={inputRef}
        type="date"
        value={date}
        aria-label="Pick a date"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const nextDate = event.target.value;
          if (nextDate) navigate(`/daily/${nextDate}`);
        }}
      />
      <Link href={`/daily/${next}`} aria-label="Next day" className={navButtonClass}>
        <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </Link>
      {date !== today ? (
        <Link
          href={`/daily/${today}`}
          className="inline-flex h-11 items-center rounded-md px-2 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-8"
        >
          Today
        </Link>
      ) : null}
    </div>
  );
}

export function DailyQuickAdd({
  date,
  today = todayISO(),
  areas = [],
}: {
  date: string;
  today?: string;
  areas?: Array<{ id: string; name: string }>;
}) {
  const [mode, setMode] = React.useState<"task" | "win">("task");
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const focus = () => {
      setMode("task");
      inputRef.current?.focus();
    };
    window.addEventListener(FOCUS_QUICK_ADD_EVENT, focus);
    return () => window.removeEventListener(FOCUS_QUICK_ADD_EVENT, focus);
  }, []);

  const parsedTask = parseQuickTaskInput(value, { today, areas });
  const shownDueDate = parsedTask.dueDate ?? date;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const rawText = value.trim();
    if (!rawText || pending) return;
    setError(null);
    setStatus(null);
    if (mode === "task") {
      const parsed = parseQuickTaskInput(value, { today, areas });
      const title = parsed.title.trim();
      if (!title) return;
      const dueDate = parsed.dueDate ?? date;
      startTransition(async () => {
        const result = await quickAddTaskAction({
          title,
          dueDate,
          priority: parsed.priority ?? "medium",
          areaId: parsed.areaId,
        });
        if ("error" in result) {
          setError(result.error);
          return;
        }
        setValue("");
        setStatus("Task added.");
      });
      return;
    }
    startTransition(async () => {
      const result = await addWinAction({ date, text: rawText });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setValue("");
      setStatus("Win added.");
    });
  };

  const hasInput = value.trim().length > 0;

  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2">
        <div
          role="group"
          aria-label="Quick add type"
          className="flex shrink-0 items-center gap-0.5 rounded-md bg-bg-muted p-0.5"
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
                  "h-11 min-w-11 rounded-[4px] px-2.5 text-[12px] font-medium transition-colors duration-150 ease-out lg:h-8 md:px-3",
                  active ? "bg-bg text-text shadow-none" : "text-text-muted hover:text-text",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <div className="relative min-w-0 flex-1">
          <Plus
            className="pointer-events-none absolute left-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-text-muted sm:block"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            ref={inputRef}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setStatus(null);
              setError(null);
            }}
            placeholder={mode === "task" ? "Add a task…" : "Add a win…"}
            aria-label={mode === "task" ? "Quick add task" : "Quick add win"}
            className="pl-3 sm:pl-9 sm:pr-24"
            maxLength={mode === "win" ? 300 : 200}
            disabled={pending}
          />
          {mode === "task" ? (
            <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 text-[11px] tabular-nums text-text-muted sm:inline">
              {relativeDayLabel(shownDueDate, today)}
            </span>
          ) : null}
        </div>
        <Button
          type="submit"
          variant={hasInput ? "default" : "outline"}
          size="icon"
          aria-label={mode === "task" ? "Add task" : "Add win"}
          className="h-11 w-11 shrink-0 md:hidden"
          disabled={pending || !hasInput}
        >
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </Button>
        <Button
          type="submit"
          variant={hasInput ? "default" : "outline"}
          size="default"
          className="hidden shrink-0 md:inline-flex"
          disabled={pending || !hasInput}
        >
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      {mode === "task" ? (
        <p className="mt-1 text-[12px] text-text-muted">Try: Call Mum tomorrow p1</p>
      ) : null}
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
