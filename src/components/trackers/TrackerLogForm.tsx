"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TrackerLogMeta } from "@/server/db/schema";
import { useToast } from "@/components/lifeos/toast";
import { logTrackerAction } from "./actions";
import { useTrackerActivity } from "./TrackerActivityProvider";

export function TrackerLogForm({
  tracker,
  badminton,
  today,
}: {
  tracker: { id: string; name: string; kind: string; unit: string };
  badminton: boolean;
  today: string;
}) {
  const uid = React.useId();
  const router = useRouter();
  const toast = useToast();
  const activity = useTrackerActivity();
  const [state, formAction, pending] = React.useActionState(
    async (prev: Parameters<typeof logTrackerAction>[0], formData: FormData) => {
      try {
        return await logTrackerAction(prev, formData);
      } catch {
        return { error: "Could not save the log. Try again." };
      }
    },
    undefined,
  );
  const formRef = React.useRef<HTMLFormElement>(null);
  const rollbackRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    if (state?.success) {
      rollbackRef.current = null;
      formRef.current?.reset();
      toast.success(state.success);
      router.refresh();
    } else if (state?.error) {
      rollbackRef.current?.();
      rollbackRef.current = null;
      toast.error(state.error);
    }
  }, [state, toast, router]);

  const isBool = tracker.kind === "bool";

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (!activity) return;
    const data = new FormData(event.currentTarget);
    const date = String(data.get("date") ?? today);
    const value = isBool ? 1 : Number(String(data.get("value") ?? "0"));
    const noteRaw = String(data.get("note") ?? "").trim();
    let meta: TrackerLogMeta | null = null;
    if (badminton) {
      const next: TrackerLogMeta = {};
      if (Number.isFinite(value) && value > 0) next.durationMin = value;
      for (const key of ["matchesPlayed", "matchesWon", "intensity"] as const) {
        const raw = String(data.get(key) ?? "").trim();
        if (!raw) continue;
        const num = Number(raw);
        if (Number.isFinite(num)) next[key] = num;
      }
      meta = Object.keys(next).length > 0 ? next : null;
    }
    rollbackRef.current = activity.addOptimisticLog({
      date,
      value: Number.isFinite(value) ? value : 0,
      note: noteRaw ? noteRaw.slice(0, 500) : null,
      meta,
    });
  }

  return (
    <form ref={formRef} action={formAction} onSubmit={handleSubmit} className="space-y-3">
      <input type="hidden" name="trackerId" value={tracker.id} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor={`${uid}-log-date`}>Date</Label>
          <Input
            id={`${uid}-log-date`}
            name="date"
            type="date"
            defaultValue={today}
            required
            disabled={pending}
          />
        </div>

        {isBool ? (
          <div className="flex items-end sm:col-span-2 lg:col-span-3">
            <p className="pb-2 text-[12px] text-text-muted">
              Saves one check-in for the chosen date. Logging the same day again replaces it.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-log-value`}>
              {badminton ? "Duration (min)" : `Value${tracker.unit ? ` (${tracker.unit})` : ""}`}
            </Label>
            <Input
              id={`${uid}-log-value`}
              name="value"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              required
              placeholder={badminton ? "e.g. 60" : "0"}
              disabled={pending}
              className="tabular-nums"
            />
          </div>
        )}

        {badminton ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-log-played`}>Matches played</Label>
              <Input
                id={`${uid}-log-played`}
                name="matchesPlayed"
                type="number"
                inputMode="numeric"
                min="0"
                max="99"
                step="1"
                placeholder="Optional"
                disabled={pending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-log-won`}>Matches won</Label>
              <Input
                id={`${uid}-log-won`}
                name="matchesWon"
                type="number"
                inputMode="numeric"
                min="0"
                max="99"
                step="1"
                placeholder="Optional"
                disabled={pending}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-log-intensity`}>Intensity</Label>
              <NativeSelect
                id={`${uid}-log-intensity`}
                name="intensity"
                defaultValue=""
                disabled={pending}
              >
                <option value="">Not set</option>
                <option value="1">1 · Light</option>
                <option value="2">2 · Easy</option>
                <option value="3">3 · Moderate</option>
                <option value="4">4 · Hard</option>
                <option value="5">5 · All out</option>
              </NativeSelect>
            </div>
          </>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${uid}-log-note`}>Note</Label>
        <Textarea
          id={`${uid}-log-note`}
          name="note"
          placeholder="Optional — opponent, pages read, how it felt…"
          maxLength={500}
          disabled={pending}
          className="min-h-[60px]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Saving…" : "Save log"}
        </Button>
      </div>
    </form>
  );
}
