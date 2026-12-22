"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { GoalStatus } from "@/server/db/schema";
import {
  deleteGoalAction,
  setGoalProgressAction,
  setGoalStatusAction,
} from "@/app/(lifeos)/goals/actions";

const STATUS_OPTIONS: Array<{ value: GoalStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
];

export function GoalStatusControl({
  goalId,
  status,
}: {
  goalId: string;
  status: GoalStatus;
}) {
  const [current, setCurrent] = React.useState<GoalStatus>(status);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();

  React.useEffect(() => {
    setCurrent(status);
  }, [status]);

  const change = (next: GoalStatus) => {
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(async () => {
      const result = await setGoalStatusAction(goalId, next);
      if (result?.error) {
        setCurrent(previous);
        setError(result.error);
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect
        aria-label="Goal status"
        value={current}
        onChange={(event) => change(event.target.value as GoalStatus)}
        className="h-11 w-auto min-w-[132px] lg:h-9"
      >
        {STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
      {error ? (
        <span role="alert" className="text-[12px] text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function ManualProgressControl({
  goalId,
  value,
}: {
  goalId: string;
  value: number;
}) {
  const [current, setCurrent] = React.useState(value);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const lastSaved = React.useRef(value);
  const [, startTransition] = React.useTransition();

  React.useEffect(() => {
    setCurrent(value);
    lastSaved.current = value;
  }, [value]);

  const save = (next: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(next)));
    if (clamped === lastSaved.current) return;
    lastSaved.current = clamped;
    setError(null);
    setSaving(true);
    startTransition(async () => {
      const result = await setGoalProgressAction(goalId, clamped);
      setSaving(false);
      if (result?.error) {
        setError(result.error);
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={current}
        aria-label="Manual progress percentage"
        onChange={(event) => setCurrent(Number(event.target.value))}
        onPointerUp={(event) => save(Number(event.currentTarget.value))}
        onKeyUp={(event) => save(Number(event.currentTarget.value))}
        onBlur={(event) => save(Number(event.currentTarget.value))}
        className="h-11 w-full max-w-[240px] cursor-pointer accent-[var(--accent)] lg:h-8"
      />
      <span className="w-12 text-[12px] tabular-nums text-text-muted">{current}%</span>
      {saving ? <span className="text-[12px] text-text-muted">Saving…</span> : null}
      {error ? (
        <span role="alert" className="text-[12px] text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function DeleteGoalButton({
  goalId,
  redirectTo = "/goals",
}: {
  goalId: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const remove = () => {
    setError(null);
    startTransition(async () => {
      const result = await deleteGoalAction(goalId);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.push(redirectTo);
    });
  };

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setConfirming(true)}
        className={cn("text-text-muted hover:text-danger")}
      >
        Delete goal
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <span className="text-text-muted">Delete this goal and its sub-goals?</span>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        className="font-medium text-danger hover:underline disabled:opacity-50"
      >
        {pending ? "Deleting…" : "Delete"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        disabled={pending}
        className="text-text-muted hover:text-text"
      >
        Cancel
      </button>
      {error ? (
        <span role="alert" className="text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}
