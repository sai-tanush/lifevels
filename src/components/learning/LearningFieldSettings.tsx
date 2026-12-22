"use client";

import * as React from "react";
import { AREA_COLOR_NAMES, AREA_COLORS } from "@/lib/area-colors";
import { ICON_OPTIONS } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteFieldAction, updateFieldAction } from "./actions";

export function LearningFieldSettings({
  field,
}: {
  field: { id: string; name: string; icon: string; color: string };
}) {
  const uid = React.useId();
  const [state, formAction, pending] = React.useActionState(updateFieldAction, undefined);
  const [confirming, setConfirming] = React.useState(false);

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="id" value={field.id} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`${uid}-edit-field-name`}>Name</Label>
            <Input
              id={`${uid}-edit-field-name`}
              name="name"
              defaultValue={field.name}
              required
              maxLength={60}
              disabled={pending}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-edit-field-icon`}>Icon</Label>
            <NativeSelect
              id={`${uid}-edit-field-icon`}
              name="icon"
              defaultValue={field.icon}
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
            <Label htmlFor={`${uid}-edit-field-color`}>Color</Label>
            <NativeSelect
              id={`${uid}-edit-field-color`}
              name="color"
              defaultValue={field.color}
              disabled={pending}
            >
              {AREA_COLOR_NAMES.map((name) => (
                <option key={name} value={name}>
                  {AREA_COLORS[name].label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save field"}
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
        <p className="text-[12px] leading-relaxed text-text-muted">
          Deleting the field removes its items and study sessions. Notes you wrote stay in the feed.
        </p>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-text-muted">Delete this field?</span>
            <form action={deleteFieldAction}>
              <input type="hidden" name="id" value={field.id} />
              <Button type="submit" variant="destructive" size="sm" className="h-11 lg:h-8">
                Delete field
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
            Delete field
          </Button>
        )}
      </div>
    </div>
  );
}
