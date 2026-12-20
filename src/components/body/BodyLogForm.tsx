"use client";

import * as React from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BODY_METRIC_FIELDS, BODY_METRIC_KEYS } from "./metrics";
import { saveBodyMetricAction } from "./actions";

export type BodyLogDefaults = {
  date: string;
  weight?: number | null;
  bodyFat?: number | null;
  waist?: number | null;
  chest?: number | null;
  arm?: number | null;
  sleepHours?: number | null;
  steps?: number | null;
  note?: string | null;
};

export function BodyLogForm({
  today,
  initial,
  onSaved,
  onClearEdit,
}: {
  today: string;
  initial?: BodyLogDefaults | null;
  onSaved?: () => void;
  onClearEdit?: () => void;
}) {
  const [state, formAction, pending] = React.useActionState(saveBodyMetricAction, undefined);
  const formRef = React.useRef<HTMLFormElement>(null);
  const editing = Boolean(initial);

  React.useEffect(() => {
    if (!state?.success) return;
    if (onSaved) onSaved();
    else formRef.current?.reset();
  }, [state, onSaved]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      {editing && initial ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
          <span>Editing {initial.date}. Saving updates that day.</span>
          {onClearEdit ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 px-2 md:h-8"
              onClick={onClearEdit}
              disabled={pending}
            >
              Stop editing
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2 space-y-1.5 md:col-span-1">
          <Label htmlFor="body-date">Date</Label>
          <Input
            id="body-date"
            name="date"
            type="date"
            required
            defaultValue={initial?.date ?? today}
            disabled={pending}
          />
        </div>
        {BODY_METRIC_KEYS.map((metric) => {
          const config = BODY_METRIC_FIELDS[metric];
          const value = initial?.[metric];
          return (
            <div key={metric} className="space-y-1.5">
              <Label htmlFor={`body-${metric}`}>
                {config.label}
                {config.unit === "%" ? " (%)" : ` (${config.unit})`}
              </Label>
              <Input
                id={`body-${metric}`}
                name={metric}
                type="number"
                inputMode={config.integer ? "numeric" : "decimal"}
                step={config.step}
                min={config.min}
                max={config.max}
                placeholder={config.placeholder}
                defaultValue={value != null ? value : ""}
                disabled={pending}
                className="tabular-nums"
              />
            </div>
          );
        })}
        <div className="col-span-2 space-y-1.5 md:col-span-4">
          <Label htmlFor="body-note">Note (optional)</Label>
          <Textarea
            id="body-note"
            name="note"
            placeholder="How you slept, a workout, anything worth remembering…"
            maxLength={500}
            defaultValue={initial?.note ?? ""}
            disabled={pending}
            className="min-h-[60px]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Saving…" : editing ? "Update entry" : "Save entry"}
        </Button>
        <span className="text-[12px] text-text-muted">Leave a field blank to skip it.</span>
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
