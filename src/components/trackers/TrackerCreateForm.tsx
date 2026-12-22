"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { ICON_OPTIONS } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createBadmintonPresetAction, createTrackerAction } from "./actions";

export type AreaOption = { id: string; name: string; color: string };

const KIND_OPTIONS = [
  { value: "bool", label: "Done / yes-no" },
  { value: "count", label: "Count" },
  { value: "duration", label: "Duration" },
  { value: "number", label: "Number" },
];

export function TrackerCreateForm({
  areas,
  hasBadminton,
  onDone,
}: {
  areas: AreaOption[];
  hasBadminton: boolean;
  onDone?: () => void;
}) {
  const uid = React.useId();
  const [state, formAction, pending] = React.useActionState(createTrackerAction, undefined);
  const [kind, setKind] = React.useState("duration");
  const [fieldError, setFieldError] = React.useState<{
    field: "name" | "targetValue";
    message: string;
  } | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const targetRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      setKind("duration");
      setFieldError(null);
      onDone?.();
    }
  }, [state, onDone]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!name) {
      event.preventDefault();
      setFieldError({ field: "name", message: "Give this tracker a name, like Reading or Water." });
      nameRef.current?.focus();
      return;
    }
    if (kind !== "bool") {
      const rawTarget = String(data.get("targetValue") ?? "").trim();
      if (rawTarget) {
        const target = Number(rawTarget);
        if (!Number.isFinite(target) || target < 0) {
          event.preventDefault();
          setFieldError({
            field: "targetValue",
            message: "Target should be a positive number, or leave it blank.",
          });
          targetRef.current?.focus();
          return;
        }
      }
    }
    setFieldError(null);
  }

  return (
    <div className="space-y-5">
      <form
        ref={formRef}
        action={formAction}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-3"
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor={`${uid}-tracker-name`}>Name</Label>
            <Input
              ref={nameRef}
              id={`${uid}-tracker-name`}
              name="name"
              placeholder="e.g. Reading, Guitar, Water"
              required
              maxLength={60}
              disabled={pending}
              aria-invalid={fieldError?.field === "name" ? true : undefined}
              aria-describedby={
                fieldError?.field === "name" ? `${uid}-tracker-name-error` : undefined
              }
              onChange={() => {
                if (fieldError?.field === "name") setFieldError(null);
              }}
            />
            {fieldError?.field === "name" ? (
              <p
                id={`${uid}-tracker-name-error`}
                role="alert"
                className="text-[12px] leading-snug text-danger"
              >
                {fieldError.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-tracker-kind`}>Kind</Label>
            <NativeSelect
              id={`${uid}-tracker-kind`}
              name="kind"
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                setFieldError(null);
              }}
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
            <Label htmlFor={`${uid}-tracker-icon`}>Icon</Label>
            <NativeSelect
              id={`${uid}-tracker-icon`}
              name="icon"
              defaultValue="activity"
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
            <Label htmlFor={`${uid}-tracker-area`}>Area</Label>
            <NativeSelect
              id={`${uid}-tracker-area`}
              name="areaId"
              defaultValue=""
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
            <div className="col-span-2 flex items-end">
              <p className="text-[12px] leading-snug text-text-muted">
                One tap marks the day done. Weekly progress counts days out of seven.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-tracker-unit`}>Unit</Label>
                <Input
                  id={`${uid}-tracker-unit`}
                  name="unit"
                  placeholder="min, pages, km"
                  maxLength={24}
                  disabled={pending}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-tracker-target`}>Target</Label>
                <Input
                  ref={targetRef}
                  id={`${uid}-tracker-target`}
                  name="targetValue"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="Optional"
                  disabled={pending}
                  aria-invalid={fieldError?.field === "targetValue" ? true : undefined}
                  aria-describedby={
                    fieldError?.field === "targetValue" ? `${uid}-tracker-target-error` : undefined
                  }
                  onChange={() => {
                    if (fieldError?.field === "targetValue") setFieldError(null);
                  }}
                />
                {fieldError?.field === "targetValue" ? (
                  <p
                    id={`${uid}-tracker-target-error`}
                    role="alert"
                    className="text-[12px] leading-snug text-danger"
                  >
                    {fieldError.message}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-tracker-period`}>Per</Label>
                <NativeSelect
                  id={`${uid}-tracker-period`}
                  name="targetPeriod"
                  defaultValue="week"
                  disabled={pending}
                >
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-tracker-direction`}>Direction</Label>
                <NativeSelect
                  id={`${uid}-tracker-direction`}
                  name="targetDirection"
                  defaultValue="at_least"
                  disabled={pending}
                >
                  <option value="at_least">At least (build up)</option>
                  <option value="at_most">At most (limit)</option>
                </NativeSelect>
              </div>
            </>
          )}
        </div>
        {kind === "bool" ? (
          <>
            <input type="hidden" name="unit" value="" />
            <input type="hidden" name="targetValue" value="1" />
            <input type="hidden" name="targetPeriod" value="day" />
            <input type="hidden" name="targetDirection" value="at_least" />
          </>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Adding…" : "Add tracker"}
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

      {!hasBadminton ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-4">
          <p className="text-[12px] text-text-muted">
            Playing badminton? The preset adds duration, matches played, matches won and intensity.
          </p>
          <form action={createBadmintonPresetAction}>
            <Button type="submit" variant="outline" size="sm">
              Add Badminton preset
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
