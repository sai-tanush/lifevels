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

export type MetricOption = { value: string; label: string };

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
}) {
  const [state, formAction, pending] = React.useActionState(saveGoalAction, undefined);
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
    <form action={formAction} className="space-y-4">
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
            defaultValue={goal?.targetValue ?? ""}
            placeholder="e.g. 100"
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal-unit">Unit</Label>
          <Input
            id="goal-unit"
            name="unit"
            defaultValue={goal?.unit ?? ""}
            placeholder="sessions, km, pages…"
            maxLength={24}
            disabled={pending}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="goal-metric">Track automatically</Label>
        <NativeSelect
          id="goal-metric"
          name="metricSource"
          value={metricSource}
          onChange={(event) => setMetricSource(event.target.value)}
          disabled={pending}
        >
          <option value="">No metric · manual or roll-up</option>
          {metricSources.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
        <p className="text-[12px] text-text-muted">
          Metric goals read live data for their period. Roll-up goals average child goals and
          linked tasks.
        </p>
      </div>

      {!metricSource ? (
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
      ) : (
        <input type="hidden" name="manualProgress" value={goal?.manualProgress ?? 0} />
      )}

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
