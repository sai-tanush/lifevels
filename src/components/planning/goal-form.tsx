"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { todayISO } from "@/lib/dates";
import type { GoalLevel, GoalStatus } from "@/server/db/schema";
import { saveGoalAction } from "@/app/(lifeos)/goals/actions";
import {
  GOAL_LEVEL_LABELS,
  GOAL_LEVEL_ORDER,
  GOAL_LEVEL_RANK,
  defaultPeriodForLevel,
} from "./goal-periods";
import { metricFormula } from "./goal-progress";

export type GoalFormGoal = {
  id: string;
  title: string;
  description: string | null;
  areaId: string | null;
  level: GoalLevel;
  parentId: string | null;
  periodStart: string;
  periodEnd: string;
  status: GoalStatus;
  targetValue: number | null;
  unit: string | null;
  metricSource: string | null;
  manualProgress: number;
};

export type GoalParentOption = {
  id: string;
  title: string;
  level: GoalLevel;
  periodStart: string;
  periodEnd: string;
};

export type GoalAreaOption = { id: string; name: string };

export type MetricOption = {
  value: string;
  label: string;
  preview?: string;
  group?: "auto" | "tracker";
  targetUnit?: string;
};

const STATUS_OPTIONS: Array<{ value: GoalStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
];

export function GoalForm({
  goal,
  areas,
  parents,
  metricSources,
  defaultLevel = "year",
  defaultPeriod,
  defaultParentId = null,
  submitLabel,
  onCancel,
  onSaved,
  focusMetric = false,
}: {
  goal?: GoalFormGoal;
  areas: GoalAreaOption[];
  parents: GoalParentOption[];
  metricSources: MetricOption[];
  defaultLevel?: GoalLevel;
  defaultPeriod?: { start: string; end: string };
  defaultParentId?: string | null;
  submitLabel?: string;
  onCancel?: () => void;
  onSaved?: () => void;
  focusMetric?: boolean;
}) {
  const [state, formAction, pending] = React.useActionState(saveGoalAction, undefined);
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (!focusMetric) return;
    formRef.current?.querySelector<HTMLSelectElement>("#goal-metric")?.focus();
  }, [focusMetric]);
  const initialLevel = goal?.level ?? defaultLevel;
  const initialPeriod =
    goal ??
    defaultPeriod ??
    defaultPeriodForLevel(initialLevel, todayISO());

  const [level, setLevel] = React.useState<GoalLevel>(initialLevel);
  const [periodStart, setPeriodStart] = React.useState(
    goal?.periodStart ?? ("start" in initialPeriod ? initialPeriod.start : initialPeriod.periodStart),
  );
  const [periodEnd, setPeriodEnd] = React.useState(
    goal?.periodEnd ?? ("end" in initialPeriod ? initialPeriod.end : initialPeriod.periodEnd),
  );
  const [metricSource, setMetricSource] = React.useState(goal?.metricSource ?? "");
  const [targetValue, setTargetValue] = React.useState(
    goal?.targetValue !== null && goal?.targetValue !== undefined ? String(goal.targetValue) : "",
  );
  const [unit, setUnit] = React.useState(goal?.unit ?? "");

  const savedRef = React.useRef(false);
  React.useEffect(() => {
    if (state?.success && !savedRef.current) {
      savedRef.current = true;
      onSaved?.();
    }
  }, [state, onSaved]);

  const onLevelChange = (value: GoalLevel) => {
    setLevel(value);
    const period = defaultPeriodForLevel(value, periodStart || todayISO());
    setPeriodStart(period.start);
    setPeriodEnd(period.end);
  };

  const autoUnitRef = React.useRef<string | null>(null);
  const onMetricChange = (value: string) => {
    setMetricSource(value);
    const option = metricSources.find((entry) => entry.value === value);
    const nextUnit = option?.targetUnit ?? "";
    const isAutoUnit = unit.trim() === "" || unit === autoUnitRef.current;
    if (isAutoUnit) {
      autoUnitRef.current = nextUnit || null;
      setUnit(nextUnit);
    }
  };

  const selectedMetric = metricSources.find((option) => option.value === metricSource);
  const metricAutoOptions = metricSources.filter((option) => option.group !== "tracker");
  const metricTrackerOptions = metricSources.filter((option) => option.group === "tracker");
  const parsedTarget =
    targetValue.trim() !== "" && Number.isFinite(Number(targetValue)) ? Number(targetValue) : null;
  const formulaPreview = metricSource
    ? metricFormula({
        level,
        periodStart,
        target: parsedTarget,
        preview: selectedMetric?.preview ?? selectedMetric?.label ?? "this metric",
        money: metricSource.startsWith("finance."),
      })
    : null;

  const parentOptions = parents
    .filter(
      (parent) =>
        GOAL_LEVEL_RANK[parent.level] < GOAL_LEVEL_RANK[level] && parent.id !== goal?.id,
    )
    .sort(
      (a, b) =>
        GOAL_LEVEL_RANK[a.level] - GOAL_LEVEL_RANK[b.level] ||
        a.periodStart.localeCompare(b.periodStart) ||
        a.title.localeCompare(b.title),
    );

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      {goal ? <input type="hidden" name="id" value={goal.id} /> : null}

      <div className="space-y-1.5">
        <Label htmlFor="goal-title">Title</Label>
        <Input
          id="goal-title"
          name="title"
          defaultValue={goal?.title ?? ""}
          placeholder="e.g. Run a half marathon"
          required
          maxLength={200}
          disabled={pending}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="goal-level">Level</Label>
          <NativeSelect
            id="goal-level"
            name="level"
            value={level}
            onChange={(event) => onLevelChange(event.target.value as GoalLevel)}
            disabled={pending}
          >
            {GOAL_LEVEL_ORDER.map((option) => (
              <option key={option} value={option}>
                {GOAL_LEVEL_LABELS[option]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal-area">Area</Label>
          <NativeSelect
            id="goal-area"
            name="areaId"
            defaultValue={goal?.areaId ?? ""}
            disabled={pending}
          >
            <option value="">No area</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="goal-parent">Parent goal</Label>
          <NativeSelect
            id="goal-parent"
            name="parentId"
            defaultValue={goal?.parentId ?? defaultParentId ?? ""}
            disabled={pending}
          >
            <option value="">No parent</option>
            {parentOptions.map((parent) => (
              <option key={parent.id} value={parent.id}>
                {GOAL_LEVEL_LABELS[parent.level]} · {parent.title}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal-status">Status</Label>
          <NativeSelect
            id="goal-status"
            name="status"
            defaultValue={goal?.status ?? "active"}
            disabled={pending}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="goal-period-start">Period start</Label>
          <Input
            id="goal-period-start"
            name="periodStart"
            type="date"
            value={periodStart}
            onChange={(event) => setPeriodStart(event.target.value)}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal-period-end">Period end</Label>
          <Input
            id="goal-period-end"
            name="periodEnd"
            type="date"
            value={periodEnd}
            onChange={(event) => setPeriodEnd(event.target.value)}
            required
            disabled={pending}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="goal-metric">Track automatically from</Label>
        <NativeSelect
          id="goal-metric"
          name="metricSource"
          value={metricSource}
          onChange={(event) => onMetricChange(event.target.value)}
          disabled={pending}
        >
          <option value="">Manual or roll-up · no automatic tracking</option>
          {metricSource && !selectedMetric ? (
            <option value={metricSource}>Source deleted — choose a new source</option>
          ) : null}
          {metricAutoOptions.length > 0 ? (
            <optgroup label="Built-in metrics">
              {metricAutoOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          {metricTrackerOptions.length > 0 ? (
            <optgroup label="Your trackers">
              {metricTrackerOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </NativeSelect>
        {metricSource && formulaPreview ? (
          <div className="rounded-md border border-border bg-bg-subtle px-3 py-2.5">
            <p className="text-[12px] font-medium leading-relaxed tabular-nums text-text">
              {formulaPreview}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">
              {parsedTarget === null
                ? "Add a target value below to track this as a percentage."
                : `Reads ${selectedMetric?.label ?? "this metric"} automatically${
                    metricSource.startsWith("finance.") ? " in ₹" : ""
                  } for the goal's period.`}
            </p>
          </div>
        ) : (
          <p className="text-[12px] leading-relaxed text-text-muted">
            Leave this off to update progress yourself, or let it average sub-goals and linked
            tasks.
          </p>
        )}
      </div>

      {metricSource ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="goal-target">
              Target value{" "}
              {metricSource.startsWith("finance.") ? (
                <span className="font-normal text-text-muted">(₹)</span>
              ) : null}
            </Label>
            <Input
              id="goal-target"
              name="targetValue"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={targetValue}
              onChange={(event) => setTargetValue(event.target.value)}
              placeholder={metricSource.startsWith("finance.") ? "e.g. 100000" : "e.g. 200"}
              required
              disabled={pending}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-unit">Unit</Label>
            <Input
              id="goal-unit"
              name="unit"
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              placeholder="sessions, km, pages…"
              maxLength={24}
              disabled={pending}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="goal-progress">Manual progress (%)</Label>
          <Input
            id="goal-progress"
            name="manualProgress"
            type="number"
            min="0"
            max="100"
            step="1"
            defaultValue={goal?.manualProgress ?? 0}
            disabled={pending}
          />
        </div>
      )}

      {metricSource ? (
        <input type="hidden" name="manualProgress" value={goal?.manualProgress ?? 0} />
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="goal-description">Notes</Label>
        <Textarea
          id="goal-description"
          name="description"
          defaultValue={goal?.description ?? ""}
          rows={3}
          maxLength={2000}
          placeholder="Why it matters, and how you'll know."
          disabled={pending}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel ?? (goal ? "Save goal" : "Add goal")}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        {state?.error ? (
          <span role="alert" className="text-[12px] text-danger">
            {state.error}
          </span>
        ) : null}
        {state?.success ? (
          <span role="status" className="text-[12px] text-success">
            {state.success}
          </span>
        ) : null}
      </div>
    </form>
  );
}

export function GoalFormCollapsible({
  triggerLabel,
  triggerVariant = "outline",
  sheetDescription,
  ...props
}: React.ComponentProps<typeof GoalForm> & {
  triggerLabel: string;
  triggerVariant?: "default" | "outline";
  sheetDescription?: string;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button type="button" variant={triggerVariant} size="sm">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {triggerLabel}
        </Button>
      }
      title={triggerLabel}
      description={sheetDescription}
    >
      <GoalForm {...props} onCancel={() => setOpen(false)} onSaved={() => setOpen(false)} />
    </ResponsiveSheet>
  );
}

export function GoalSourceWarning({
  goal,
  areas,
  parents,
  metricSources,
}: {
  goal: GoalFormGoal;
  areas: GoalAreaOption[];
  parents: GoalParentOption[];
  metricSources: MetricOption[];
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12px] text-text-muted">Source deleted. Choose a new source</span>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Choose source
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title="Edit goal"
        description="Choose a new source for this goal."
      >
        <GoalForm
          goal={goal}
          areas={areas}
          parents={parents}
          metricSources={metricSources}
          focusMetric
          submitLabel="Save goal"
          onCancel={() => setOpen(false)}
          onSaved={() => setOpen(false)}
        />
      </ResponsiveSheet>
    </div>
  );
}
