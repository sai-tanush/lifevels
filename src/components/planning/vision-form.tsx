"use client";

import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { areaColorVar } from "@/lib/area-colors";
import { resolveIcon } from "@/lib/icons";
import { saveVisionAction } from "@/app/(lifeos)/vision/actions";

export type VisionAreaOption = {
  id: string;
  name: string;
  color: string;
  icon: string;
};

export function VisionForm({
  year,
  theme: initialTheme,
  statement: initialStatement,
  areas,
  areaStatements,
  onSaved,
  onCancel,
}: {
  year: number;
  theme: string;
  statement: string;
  areas: VisionAreaOption[];
  areaStatements: Record<string, string>;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const [state, formAction, pending] = React.useActionState(saveVisionAction, undefined);
  const savedRef = React.useRef(false);

  React.useEffect(() => {
    if (state?.success && !savedRef.current) {
      savedRef.current = true;
      onSaved?.();
    }
  }, [state, onSaved]);

  return (
    <form action={formAction} className="space-y-8 md:space-y-12">
      <input type="hidden" name="year" value={year} />

      <div className="space-y-5">
        <div className="max-w-[640px] space-y-1.5">
          <Label htmlFor="vision-theme">Year theme</Label>
          <Input
            id="vision-theme"
            name="theme"
            defaultValue={initialTheme}
            placeholder="One line for the year…"
            maxLength={160}
            disabled={pending}
            className="text-[14px]"
          />
        </div>
        <div className="max-w-[760px] space-y-1.5">
          <Label htmlFor="vision-statement">Vision statement</Label>
          <Textarea
            id="vision-statement"
            name="statement"
            defaultValue={initialStatement}
            rows={3}
            maxLength={4000}
            placeholder="What is this year about?"
            disabled={pending}
            className="leading-relaxed"
          />
        </div>
      </div>

      <div className="border-t border-border pt-8 md:pt-12">
        <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-text">
          Area visions
        </h2>
        <p className="mt-0.5 text-[13px] text-text-muted">
          What a good year looks like in each area of life.
        </p>

        {areas.length === 0 ? (
          <p className="mt-5 text-[13px] text-text-muted">
            No areas yet. Add areas in Settings to write a vision for each one.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-border/70">
            {areas.map((area) => {
              const Icon = resolveIcon(area.icon);
              return (
                <div
                  key={area.id}
                  className="grid gap-2.5 py-5 md:grid-cols-[180px_minmax(0,1fr)] md:gap-6"
                >
                  <div className="flex items-start gap-2 pt-1">
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <Label
                      htmlFor={`vision-area-${area.id}`}
                      className="flex items-center gap-2 text-[13px] font-medium text-text"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: areaColorVar(area.color) }}
                        aria-hidden="true"
                      />
                      {area.name}
                    </Label>
                  </div>
                  <Textarea
                    id={`vision-area-${area.id}`}
                    name={`area_${area.id}`}
                    defaultValue={areaStatements[area.id] ?? ""}
                    rows={2}
                    maxLength={2000}
                    placeholder={`A good year in ${area.name}.`}
                    disabled={pending}
                    className="min-h-[68px] leading-relaxed"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save vision"}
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

export function VisionEditSheet({
  year,
  theme,
  statement,
  areas,
  areaStatements,
  hasVision,
}: {
  year: number;
  theme: string;
  statement: string;
  areas: VisionAreaOption[];
  areaStatements: Record<string, string>;
  hasVision: boolean;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button type="button" variant={hasVision ? "outline" : "default"} size="sm">
          {hasVision ? (
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {hasVision ? "Edit vision" : "Set vision"}
        </Button>
      }
      title={hasVision ? "Edit vision" : "Set your vision"}
      description={`Theme, statement and area visions for ${year}.`}
    >
      <VisionForm
        year={year}
        theme={theme}
        statement={statement}
        areas={areas}
        areaStatements={areaStatements}
        onSaved={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </ResponsiveSheet>
  );
}
