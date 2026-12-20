"use client";

import * as React from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREA_COLORS, AREA_COLOR_NAMES, areaColorVar } from "@/lib/area-colors";
import { ICON_OPTIONS, resolveIcon } from "@/lib/icons";
import { createAreaAction, deleteAreaAction, updateAreaAction } from "./actions";

export type AreaItem = {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string | null;
};

function ColorOptions() {
  return (
    <>
      {AREA_COLOR_NAMES.map((color) => (
        <option key={color} value={color}>
          {AREA_COLORS[color].label}
        </option>
      ))}
    </>
  );
}

function IconOptions() {
  return (
    <>
      {ICON_OPTIONS.map((option) => (
        <option key={option.name} value={option.name}>
          {option.label}
        </option>
      ))}
    </>
  );
}

function CreateAreaForm() {
  const [state, formAction, pending] = React.useActionState(createAreaAction, undefined);

  return (
    <form action={formAction} className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_132px_112px_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="new-area-name">New area</Label>
          <Input
            id="new-area-name"
            name="name"
            placeholder="e.g. Creativity"
            required
            maxLength={60}
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-area-icon">Icon</Label>
          <NativeSelect id="new-area-icon" name="icon" defaultValue="circle" disabled={pending}>
            <IconOptions />
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-area-color">Color</Label>
          <NativeSelect id="new-area-color" name="color" defaultValue="gray" disabled={pending}>
            <ColorOptions />
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline" disabled={pending} className="sm:h-9">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Adding…" : "Add area"}
        </Button>
      </div>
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
    </form>
  );
}

function AreaRow({ area }: { area: AreaItem }) {
  const [state, formAction, pending] = React.useActionState(updateAreaAction, undefined);
  const [confirming, setConfirming] = React.useState(false);
  const Icon = resolveIcon(area.icon);

  return (
    <li className="py-4 first:pt-3">
      <form action={formAction} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input type="hidden" name="id" value={area.id} />
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-muted text-text-muted"
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <Input
            aria-label={`${area.name} name`}
            name="name"
            defaultValue={area.name}
            required
            maxLength={60}
            disabled={pending}
            className="max-w-[240px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 pl-[42px] sm:pl-0">
          <NativeSelect
            aria-label={`${area.name} icon`}
            name="icon"
            defaultValue={area.icon}
            disabled={pending}
            className="w-[128px]"
          >
            <IconOptions />
          </NativeSelect>
          <div className="relative">
            <span
              className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
              style={{ backgroundColor: areaColorVar(area.color) }}
              aria-hidden="true"
            />
            <NativeSelect
              aria-label={`${area.name} color`}
              name="color"
              defaultValue={area.color}
              disabled={pending}
              className="w-[112px] pl-7"
            >
              <ColorOptions />
            </NativeSelect>
          </div>
          <Button type="submit" variant="outline" size="sm" disabled={pending}>
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>

      <div className="mt-1.5 flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 pl-[42px] text-[12px] sm:pl-[42px]">
        {state?.error ? (
          <span role="alert" className="text-danger">
            {state.error}
          </span>
        ) : null}
        {state?.success ? (
          <span role="status" className="text-success">
            {state.success}
          </span>
        ) : null}
        {confirming ? (
          <form action={deleteAreaAction} className="inline-flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={area.id} />
            <span className="text-text-muted">Delete {area.name}?</span>
            <button type="submit" className="font-medium text-danger hover:underline">
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="text-text-muted hover:text-text"
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex items-center gap-1.5 text-text-muted transition-colors duration-150 ease-out hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

export function AreasManager({ areas }: { areas: AreaItem[] }) {
  return (
    <div className="space-y-5">
      <CreateAreaForm />
      {areas.length === 0 ? (
        <p className="text-[13px] text-text-muted">No areas yet. Add one above.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {areas.map((area) => (
            <AreaRow key={area.id} area={area} />
          ))}
        </ul>
      )}
      <p className="max-w-[640px] text-[12px] leading-relaxed text-text-muted">
        Deleting an area keeps its goals and tasks but unlinks them. Area colors appear as dots,
        tags and chart series across the app.
      </p>
    </div>
  );
}
