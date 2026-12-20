"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { AREA_COLOR_NAMES, AREA_COLORS } from "@/lib/area-colors";
import { ICON_OPTIONS } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createFieldAction } from "./actions";

export function LearningFieldCreateForm({ onDone }: { onDone?: () => void }) {
  const [state, formAction, pending] = React.useActionState(createFieldAction, undefined);
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      onDone?.();
    }
  }, [state, onDone]);

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="field-name">Name</Label>
          <Input
            id="field-name"
            name="name"
            placeholder="e.g. AI/ML, System Design, Spanish"
            required
            maxLength={60}
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="field-icon">Icon</Label>
          <NativeSelect id="field-icon" name="icon" defaultValue="book-open" disabled={pending}>
            {ICON_OPTIONS.map((option) => (
              <option key={option.name} value={option.name}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="field-color">Color</Label>
          <NativeSelect id="field-color" name="color" defaultValue="blue" disabled={pending}>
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
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Adding…" : "Add field"}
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
