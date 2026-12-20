"use client";

import * as React from "react";
import { Play, Plus, Square } from "lucide-react";
import type { FormState } from "@/lib/form-state";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { logSessionAction } from "./actions";

function formatClock(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function LearningSessionLogger({
  fieldId,
  items,
  today,
  autoStart = false,
}: {
  fieldId: string;
  items: { id: string; title: string }[];
  today: string;
  autoStart?: boolean;
}) {
  const [itemId, setItemId] = React.useState("");
  const [startedAt, setStartedAt] = React.useState<number | null>(null);
  const [elapsed, setElapsed] = React.useState(0);
  const [timerNote, setTimerNote] = React.useState("");
  const [timerResult, setTimerResult] = React.useState<FormState>(undefined);
  const [savingTimer, startTimerSave] = React.useTransition();

  const [manualState, manualAction, manualPending] = React.useActionState(
    logSessionAction,
    undefined,
  );
  const manualRef = React.useRef<HTMLFormElement>(null);
  const timerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (startedAt == null) return;
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [startedAt]);

  React.useEffect(() => {
    if (manualState?.success) manualRef.current?.reset();
  }, [manualState]);

  const startTimer = React.useCallback(() => {
    setTimerResult(undefined);
    setElapsed(0);
    setStartedAt(Date.now());
  }, []);

  const autoStarted = React.useRef(false);
  React.useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    startTimer();
  }, [autoStart, startTimer]);

  React.useEffect(() => {
    const onStart = () => {
      if (savingTimer) return;
      if (startedAt == null) startTimer();
      timerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    window.addEventListener("learning:start-session", onStart);
    return () => window.removeEventListener("learning:start-session", onStart);
  }, [savingTimer, startedAt, startTimer]);

  function stopTimer() {
    if (startedAt == null || savingTimer) return;
    const seconds = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
    const minutes = Math.max(1, Math.round(seconds / 60));
    const formData = new FormData();
    formData.set("fieldId", fieldId);
    if (itemId) formData.set("itemId", itemId);
    formData.set("date", today);
    formData.set("minutes", String(minutes));
    formData.set("notes", timerNote);
    startTimerSave(async () => {
      const result = await logSessionAction(undefined, formData);
      setTimerResult(result);
      if (result?.success) {
        setStartedAt(null);
        setElapsed(0);
        setTimerNote("");
      }
    });
  }

  function cancelTimer() {
    setStartedAt(null);
    setElapsed(0);
    setTimerResult(undefined);
  }

  const running = startedAt != null;

  return (
    <div className="space-y-6">
      <div className="max-w-full space-y-1.5 sm:max-w-[360px]">
        <Label htmlFor="session-item">Item (optional)</Label>
        <NativeSelect
          id="session-item"
          value={itemId}
          onChange={(event) => setItemId(event.target.value)}
          disabled={savingTimer}
        >
          <option value="">General study — no specific item</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div
        ref={timerRef}
        className="flex flex-col gap-5 rounded-md border border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
      >
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <span
              className="block text-[48px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-text"
              aria-label="Elapsed time"
            >
              {formatClock(elapsed)}
            </span>
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-text-muted">
              {running ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                  Session running
                </>
              ) : (
                "Ready when you are"
              )}
            </p>
          </div>
          <div className="max-w-[360px]">
            <Label htmlFor="timer-note" className="sr-only">
              Note for this session
            </Label>
            <Input
              id="timer-note"
              value={timerNote}
              onChange={(event) => setTimerNote(event.target.value)}
              placeholder="Optional note — what you covered"
              maxLength={500}
              disabled={savingTimer}
            />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {running ? (
            <>
              <Button
                type="button"
                onClick={stopTimer}
                disabled={savingTimer}
                className="h-12 w-full px-5 text-[14px] sm:w-auto"
              >
                <Square className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {savingTimer ? "Saving…" : "Stop & save"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={cancelTimer}
                disabled={savingTimer}
                className="h-12 sm:h-12"
              >
                Cancel
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={startTimer}
              disabled={savingTimer}
              className="h-12 w-full px-5 text-[14px] sm:w-auto"
            >
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Start session
            </Button>
          )}
        </div>
      </div>

      {timerResult?.error ? (
        <p role="alert" className="text-[12px] text-danger">
          {timerResult.error}
        </p>
      ) : null}
      {timerResult?.success ? (
        <p role="status" className="text-[12px] text-success">
          {timerResult.success}
        </p>
      ) : null}

      <details className="group border-t border-border pt-4">
        <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
          <Plus
            className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-45"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Log manually
        </summary>
        <form ref={manualRef} action={manualAction} className="mt-4 space-y-3">
          <input type="hidden" name="fieldId" value={fieldId} />
          <input type="hidden" name="itemId" value={itemId} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="session-date">Date</Label>
              <Input
                id="session-date"
                name="date"
                type="date"
                defaultValue={today}
                required
                disabled={manualPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="session-minutes">Minutes</Label>
              <Input
                id="session-minutes"
                name="minutes"
                type="number"
                inputMode="numeric"
                min="1"
                max="1440"
                step="1"
                required
                placeholder="e.g. 45"
                disabled={manualPending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-3">
              <Label htmlFor="session-notes">Notes</Label>
              <Textarea
                id="session-notes"
                name="notes"
                placeholder="Optional — chapter, problems solved, takeaways"
                maxLength={500}
                disabled={manualPending}
                className="min-h-[60px]"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="outline" disabled={manualPending}>
              {manualPending ? "Saving…" : "Save session"}
            </Button>
            {manualState?.error ? (
              <p role="alert" className="text-[12px] text-danger">
                {manualState.error}
              </p>
            ) : null}
            {manualState?.success ? (
              <p role="status" className="text-[12px] text-success">
                {manualState.success}
              </p>
            ) : null}
          </div>
        </form>
      </details>
    </div>
  );
}
