"use client";

import * as React from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BODY_METRIC_FIELDS, BODY_METRIC_KEYS, type BodyMetricKey } from "./metrics";
import { formatDate } from "@/lib/dates";
import { saveBodyMetricAction } from "./actions";

export type BodyLogDraft = {
  date: string;
  weight: number | null;
  bodyFat: number | null;
  waist: number | null;
  chest: number | null;
  arm: number | null;
  sleepHours: number | null;
  steps: number | null;
  note: string | null;
};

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
  onOptimistic,
  onOptimisticFailed,
  notify,
}: {
  today: string;
  initial?: BodyLogDefaults | null;
  onSaved?: () => void;
  onClearEdit?: () => void;
  onOptimistic?: (draft: BodyLogDraft) => void;
  onOptimisticFailed?: (draft: BodyLogDraft) => void;
  notify?: (input: { message: string; tone?: "default" | "error" }) => void;
}) {
  const uid = React.useId();
  const [state, formAction, pending] = React.useActionState(
    async (prev: Parameters<typeof saveBodyMetricAction>[0], formData: FormData) => {
      try {
        return await saveBodyMetricAction(prev, formData);
      } catch {
        return { error: "Could not save the entry. Try again." };
      }
    },
    undefined,
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const formRef = React.useRef<HTMLFormElement>(null);
  const draftRef = React.useRef<BodyLogDraft | null>(null);
  const editing = Boolean(initial);

  React.useEffect(() => {
    if (state?.success) {
      draftRef.current = null;
      setErrors({});
      notify?.({ message: "Entry saved" });
      if (onSaved) onSaved();
      else formRef.current?.reset();
    } else if (state?.error) {
      if (draftRef.current) onOptimisticFailed?.(draftRef.current);
      draftRef.current = null;
      notify?.({ message: state.error, tone: "error" });
    }
  }, [state, onSaved, onOptimisticFailed, notify]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const next: Record<string, string> = {};
    const date = String(data.get("date") ?? "").trim();
    const draft: BodyLogDraft = {
      date,
      weight: null,
      bodyFat: null,
      waist: null,
      chest: null,
      arm: null,
      sleepHours: null,
      steps: null,
      note: String(data.get("note") ?? "").trim() || null,
    };
    if (!date) {
      next.date = "Pick a date for this entry.";
    }
    let hasValue = false;
    for (const metric of BODY_METRIC_KEYS) {
      const raw = String(data.get(metric) ?? "").trim();
      if (!raw) continue;
      const config = BODY_METRIC_FIELDS[metric];
      const num = Number(raw);
      if (!Number.isFinite(num) || num < config.min || num > config.max) {
        const suffix = config.unit === "%" ? "%" : config.unit ? ` ${config.unit}` : "";
        next[metric] =
          `${config.label} should be between ${config.min}${suffix} and ${config.max}${suffix}.`;
        continue;
      }
      if (config.integer && !Number.isInteger(num)) {
        next[metric] = `${config.label} should be a whole number.`;
        continue;
      }
      draft[metric as BodyMetricKey] = num;
      hasValue = true;
    }
    if (Object.keys(next).length === 0 && !hasValue) {
      next.general = "Add at least one measurement before saving.";
    }
    if (Object.keys(next).length > 0) {
      event.preventDefault();
      setErrors(next);
      const firstField = ["date", ...BODY_METRIC_KEYS].find((key) => next[key]);
      if (firstField) document.getElementById(`body-${firstField}`)?.focus();
      return;
    }
    setErrors({});
    draftRef.current = draft;
    onOptimistic?.(draft);
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4"
    >
      {editing && initial ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
          <span>Editing {formatDate(initial.date)}. Saving updates that day.</span>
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
          <Label htmlFor={`${uid}-body-date`}>Date</Label>
          <Input
            id={`${uid}-body-date`}
            name="date"
            type="date"
            required
            defaultValue={initial?.date ?? today}
            disabled={pending}
            aria-invalid={errors.date ? true : undefined}
            aria-describedby={errors.date ? `${uid}-body-date-error` : undefined}
            onChange={() => {
              if (errors.date) setErrors((prev) => ({ ...prev, date: "" }));
            }}
          />
          {errors.date ? (
            <p
              id={`${uid}-body-date-error`}
              role="alert"
              className="text-[12px] leading-snug text-danger"
            >
              {errors.date}
            </p>
          ) : null}
        </div>
        {BODY_METRIC_KEYS.map((metric) => {
          const config = BODY_METRIC_FIELDS[metric];
          const value = initial?.[metric];
          return (
            <div key={metric} className="space-y-1.5">
              <Label htmlFor={`${uid}-body-${metric}`}>
                {config.label}
                {config.unit === "%" ? " (%)" : ` (${config.unit})`}
              </Label>
              <Input
                id={`${uid}-body-${metric}`}
                name={metric}
                type="number"
                inputMode={config.integer ? "numeric" : "decimal"}
                step={config.step}
                min={config.min}
                max={config.max}
                placeholder={config.placeholder}
                defaultValue={value != null ? value : ""}
                disabled={pending}
                aria-invalid={errors[metric] ? true : undefined}
                aria-describedby={errors[metric] ? `body-${metric}-error` : undefined}
                onChange={() => {
                  if (errors[metric]) setErrors((prev) => ({ ...prev, [metric]: "", general: "" }));
                }}
                className="tabular-nums"
              />
              {errors[metric] ? (
                <p
                  id={`${uid}-body-${metric}-error`}
                  role="alert"
                  className="text-[12px] leading-snug text-danger"
                >
                  {errors[metric]}
                </p>
              ) : null}
            </div>
          );
        })}
        <div className="col-span-2 space-y-1.5 md:col-span-4">
          <Label htmlFor={`${uid}-body-note`}>Note (optional)</Label>
          <Textarea
            id={`${uid}-body-note`}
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
        {errors.general ? (
          <p role="alert" className="text-[12px] text-danger">
            {errors.general}
          </p>
        ) : null}
      </div>
    </form>
  );
}
