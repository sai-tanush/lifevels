"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Play, Plus, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/lifeos/toast";
import { logSessionAction } from "./actions";
import { useLearningSessions } from "./LearningSessionsContext";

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
  const uid = React.useId();
  const router = useRouter();
  const toast = useToast();
  const sessionsCtx = useLearningSessions();
  const [itemId, setItemId] = React.useState("");
  const [startedAt, setStartedAt] = React.useState<number | null>(null);
  const [elapsed, setElapsed] = React.useState(0);
  const [timerNote, setTimerNote] = React.useState("");
  const [savingTimer, startTimerSave] = React.useTransition();

  const [manualState, manualAction, manualPending] = React.useActionState(
    async (prev: Parameters<typeof logSessionAction>[0], formData: FormData) => {
      try {
        return await logSessionAction(prev, formData);
      } catch {
        return { error: "Could not save the session. Try again." };
      }
    },
    undefined,
  );
  const [manualErrors, setManualErrors] = React.useState<{
    date?: string;
    minutes?: string;
  }>({});
  const manualRef = React.useRef<HTMLFormElement>(null);
  const timerRef = React.useRef<HTMLDivElement>(null);
  const manualRollbackRef = React.useRef<(() => void) | null>(null);

  function itemTitleFor(id: string): string | null {
    if (!id) return null;
    return items.find((item) => item.id === id)?.title ?? null;
  }

  function handleManualSubmit(event: React.FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const next: { date?: string; minutes?: string } = {};
    const date = String(data.get("date") ?? "").trim();
    if (!date) {
      next.date = "Pick a date for this session.";
    }
    const rawMinutes = String(data.get("minutes") ?? "").trim();
    const minutes = Number(rawMinutes);
    if (!rawMinutes || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      next.minutes = "Enter whole minutes between 1 and 1,440.";
    }
    if (next.date || next.minutes) {
      event.preventDefault();
      setManualErrors(next);
      document
        .getElementById(next.date ? `${uid}-session-date` : `${uid}-session-minutes`)
        ?.focus();
      return;
    }
    setManualErrors({});
    if (sessionsCtx) {
      const notes = String(data.get("notes") ?? "").trim();
      const formItemId = String(data.get("itemId") ?? "").trim() || itemId;
      manualRollbackRef.current = sessionsCtx.addOptimisticSession({
        date,
        minutes,
        itemTitle: itemTitleFor(formItemId),
        notes: notes ? notes.slice(0, 500) : null,
      });
    }
  }

  React.useEffect(() => {
    if (startedAt == null) return;
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [startedAt]);

  React.useEffect(() => {
    if (manualState?.success) {
      manualRollbackRef.current = null;
      manualRef.current?.reset();
      setManualErrors({});
      toast.success(manualState.success);
      router.refresh();
    } else if (manualState?.error) {
      manualRollbackRef.current?.();
      manualRollbackRef.current = null;
      toast.error(manualState.error);
    }
  }, [manualState, toast, router]);

  const startTimer = React.useCallback(() => {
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
    const noteSnapshot = timerNote;
    const formData = new FormData();
    formData.set("fieldId", fieldId);
    if (itemId) formData.set("itemId", itemId);
    formData.set("date", today);
    formData.set("minutes", String(minutes));
    formData.set("notes", noteSnapshot);
    const prevStartedAt = startedAt;
    const prevElapsed = elapsed;
    const rollback = sessionsCtx?.addOptimisticSession({
      date: today,
      minutes,
      itemTitle: itemTitleFor(itemId),
      notes: noteSnapshot.trim() ? noteSnapshot.trim().slice(0, 500) : null,
    });
    setStartedAt(null);
    setElapsed(0);
    setTimerNote("");
    startTimerSave(async () => {
      let result: Awaited<ReturnType<typeof logSessionAction>>;
      try {
        result = await logSessionAction(undefined, formData);
      } catch {
        result = { error: "Could not save the session. Try again." };
      }
      if (result?.success) {
        toast.success(result.success);
        router.refresh();
      } else {
        rollback?.();
        setStartedAt(prevStartedAt);
        setElapsed(prevElapsed);
        setTimerNote(noteSnapshot);
        toast.error(result?.error ?? "Could not save the session.");
      }
    });
  }

  function cancelTimer() {
    setStartedAt(null);
    setElapsed(0);
  }

  const running = startedAt != null;

  return (
    <div className="space-y-6">
      <div className="max-w-full space-y-1.5 sm:max-w-[360px]">
        <Label htmlFor={`${uid}-session-item`}>Item (optional)</Label>
        <NativeSelect
          id={`${uid}-session-item`}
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
              className="block text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-text"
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
            <Label htmlFor={`${uid}-timer-note`} className="sr-only">
              Note for this session
            </Label>
            <Input
              id={`${uid}-timer-note`}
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

      <details className="group border-t border-border pt-4">
        <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
          <Plus
            className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-45"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Log manually
        </summary>
        <form
          ref={manualRef}
          action={manualAction}
          onSubmit={handleManualSubmit}
          noValidate
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="fieldId" value={fieldId} />
          <input type="hidden" name="itemId" value={itemId} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-session-date`}>Date</Label>
              <Input
                id={`${uid}-session-date`}
                name="date"
                type="date"
                defaultValue={today}
                required
                disabled={manualPending}
                aria-invalid={manualErrors.date ? true : undefined}
                aria-describedby={manualErrors.date ? `${uid}-session-date-error` : undefined}
                onChange={() => {
                  if (manualErrors.date) setManualErrors((prev) => ({ ...prev, date: undefined }));
                }}
              />
              {manualErrors.date ? (
                <p
                  id={`${uid}-session-date-error`}
                  role="alert"
                  className="text-[12px] leading-snug text-danger"
                >
                  {manualErrors.date}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-session-minutes`}>Minutes</Label>
              <Input
                id={`${uid}-session-minutes`}
                name="minutes"
                type="number"
                inputMode="numeric"
                min="1"
                max="1440"
                step="1"
                required
                placeholder="e.g. 45"
                disabled={manualPending}
                aria-invalid={manualErrors.minutes ? true : undefined}
                aria-describedby={manualErrors.minutes ? `${uid}-session-minutes-error` : undefined}
                onChange={() => {
                  if (manualErrors.minutes)
                    setManualErrors((prev) => ({ ...prev, minutes: undefined }));
                }}
                className="tabular-nums"
              />
              {manualErrors.minutes ? (
                <p
                  id={`${uid}-session-minutes-error`}
                  role="alert"
                  className="text-[12px] leading-snug text-danger"
                >
                  {manualErrors.minutes}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5 sm:col-span-3">
              <Label htmlFor={`${uid}-session-notes`}>Notes</Label>
              <Textarea
                id={`${uid}-session-notes`}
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
          </div>
        </form>
      </details>
    </div>
  );
}
