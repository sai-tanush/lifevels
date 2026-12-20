"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BODY_METRIC_FIELDS, BODY_METRIC_KEYS, type BodyTargets } from "./metrics";
import { saveBodyTargetsAction } from "./actions";

export function BodyTargetsForm({ targets }: { targets: BodyTargets }) {
  const [state, formAction, pending] = React.useActionState(saveBodyTargetsAction, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {BODY_METRIC_KEYS.map((metric) => {
          const config = BODY_METRIC_FIELDS[metric];
          return (
            <div key={metric} className="space-y-1.5">
              <Label htmlFor={`target-${metric}`}>
                Target {config.label.toLowerCase()}
                {config.unit === "%" ? " (%)" : ` (${config.unit})`}
              </Label>
              <Input
                id={`target-${metric}`}
                name={`target_${metric}`}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                placeholder="No target"
                defaultValue={targets[metric] ?? ""}
                disabled={pending}
                className="tabular-nums"
              />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Save targets"}
        </Button>
        <span className="text-[12px] text-text-muted">
          Targets draw the dashed reference line on each chart. Leave blank to remove.
        </span>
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
