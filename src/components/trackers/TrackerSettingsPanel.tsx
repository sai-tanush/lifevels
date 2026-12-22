"use client";

import * as React from "react";
import { ICON_OPTIONS } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TrackerWithArea } from "@/server/services/trackers";
import { deleteTrackerAction, toggleTrackerActiveAction, updateTrackerAction } from "./actions";

const KIND_OPTIONS = [
  { value: "bool", label: "Done / yes-no" },
  { value: "count", label: "Count" },
  { value: "duration", label: "Duration" },
  { value: "number", label: "Number" },
];

export function TrackerSettingsPanel({
  tracker,
  areas,
  canDelete,
}: {
  tracker: TrackerWithArea;
  areas: { id: string; name: string }[];
  /** Presets that back other features (Badminton) stay around. */
  canDelete: boolean;
}) {
  const uid = React.useId();
  const [state, formAction, pending] = React.useActionState(updateTrackerAction, undefined);
  const [kind, setKind] = React.useState<string>(tracker.kind);
  const [confirming, setConfirming] = React.useState(false);

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="id" value={tracker.id} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`${uid}-edit-tracker-name`}>Name</Label>
            <Input
              id={`${uid}-edit-tracker-name`}
              name="name"
              defaultValue={tracker.name}
              required
              maxLength={60}
              disabled={pending}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-edit-tracker-kind`}>Kind</Label>
            <NativeSelect
              id={`${uid}-edit-tracker-kind`}
              name="kind"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
              disabled={pending}
            >
              {KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-edit-tracker-icon`}>Icon</Label>
            <NativeSelect
              id={`${uid}-edit-tracker-icon`}
              name="icon"
              defaultValue={tracker.icon}
              disabled={pending}
            >
              {ICON_OPTIONS.map((option) => (
                <option key={option.name} value={option.name}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-edit-tracker-area`}>Area</Label>
            <NativeSelect
              id={`${uid}-edit-tracker-area`}
              name="areaId"
              defaultValue={tracker.areaId ?? ""}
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
          {kind === "bool" ? (
            <>
              <input type="hidden" name="unit" value="" />
              <input type="hidden" name="targetValue" value="1" />
              <input type="hidden" name="targetPeriod" value="day" />
              <input type="hidden" name="targetDirection" value="at_least" />
              <div className="flex items-end sm:col-span-2 lg:col-span-3">
                <p className="pb-2 text-[12px] leading-snug text-text-muted">
                  Done trackers count one check-in per day, with a weekly target of seven days.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-edit-tracker-unit`}>Unit</Label>
                <Input
                  id={`${uid}-edit-tracker-unit`}
                  name="unit"
                  defaultValue={tracker.unit}
                  placeholder="min, pages, km"
                  maxLength={24}
                  disabled={pending}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-edit-tracker-target`}>Target</Label>
                <Input
                  id={`${uid}-edit-tracker-target`}
                  name="targetValue"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  defaultValue={tracker.targetValue ?? ""}
                  placeholder="Optional"
                  disabled={pending}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-edit-tracker-period`}>Per</Label>
                <NativeSelect
                  id={`${uid}-edit-tracker-period`}
                  name="targetPeriod"
                  defaultValue={tracker.targetPeriod}
                  disabled={pending}
                >
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-edit-tracker-direction`}>Direction</Label>
                <NativeSelect
                  id={`${uid}-edit-tracker-direction`}
                  name="targetDirection"
                  defaultValue={tracker.targetDirection ?? "at_least"}
                  disabled={pending}
                >
                  <option value="at_least">At least (build up)</option>
                  <option value="at_most">At most (limit)</option>
                </NativeSelect>
              </div>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-[12px] text-text-muted">
          {tracker.active
            ? "Archived trackers hide from the hobbies list but keep their history."
            : "This tracker is archived. Restore it to log again from the hobbies list."}
        </p>
        <form action={toggleTrackerActiveAction}>
          <input type="hidden" name="id" value={tracker.id} />
          <Button type="submit" variant="outline" size="sm" className="h-11 lg:h-8">
            {tracker.active ? "Archive tracker" : "Restore tracker"}
          </Button>
        </form>
      </div>

      {canDelete ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-text-muted">
            Deleting removes the tracker and all of its logs. This cannot be undone.
          </p>
          {confirming ? (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-text-muted">Delete permanently?</span>
              <form action={deleteTrackerAction}>
                <input type="hidden" name="id" value={tracker.id} />
                <Button type="submit" variant="destructive" size="sm" className="h-11 lg:h-8">
                  Delete tracker
                </Button>
              </form>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-11 lg:h-8"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 text-text-muted hover:text-danger lg:h-8"
              onClick={() => setConfirming(true)}
            >
              Delete tracker
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
