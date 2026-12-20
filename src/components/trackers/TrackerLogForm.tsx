"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { logTrackerAction } from "./actions";

export function TrackerLogForm({
  tracker,
  badminton,
  today,
}: {
  tracker: { id: string; name: string; kind: string; unit: string };
  badminton: boolean;
  today: string;
}) {
  const [state, formAction, pending] = React.useActionState(logTrackerAction, undefined);
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  const isBool = tracker.kind === "bool";

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <input type="hidden" name="trackerId" value={tracker.id} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="log-date">Date</Label>
          <Input
            id="log-date"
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
            <Label htmlFor="log-value">
              {badminton ? "Duration (min)" : `Value${tracker.unit ? ` (${tracker.unit})` : ""}`}
            </Label>
            <Input
              id="log-value"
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
              <Label htmlFor="log-played">Matches played</Label>
              <Input
                id="log-played"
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
              <Label htmlFor="log-won">Matches won</Label>
              <Input
                id="log-won"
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
              <Label htmlFor="log-intensity">Intensity</Label>
              <NativeSelect id="log-intensity" name="intensity" defaultValue="" disabled={pending}>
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
        <Label htmlFor="log-note">Note</Label>
        <Textarea
          id="log-note"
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
        {state?.error ? (
          <p role="alert" className="text-[12px] text-danger">
            {state.error}
          </p>
        ) : null}
        {state?.success ? (
          <p role="status" className="text-[12px] text-success">
            {state.success}
          </p>
        ) : null}
      </div>
    </form>
  );
}
