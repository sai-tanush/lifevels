"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import type { FormState } from "@/lib/form-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { useToast } from "@/components/lifeos/toast";
import { logScreenTimeAction } from "./actions";
import { formatValue } from "./format";

export type ScreenTimeTrackerField = {
  id: string;
  name: string;
  unit: string;
  kind: string;
  targetValue: number | null;
};

export function ScreenTimeLogSheet({
  trackers,
  today,
  initialOpen = false,
  showTrigger = true,
}: {
  trackers: ScreenTimeTrackerField[];
  today: string;
  initialOpen?: boolean;
  showTrigger?: boolean;
}) {
  const uid = React.useId();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(initialOpen);
  const formRef = React.useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = React.useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      try {
        return await logScreenTimeAction(prev, formData);
      } catch {
        return { error: "Could not save the screen time. Try again." };
      }
    },
    undefined,
  );

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!next && typeof window !== "undefined" && window.location.search) {
        router.replace("/hobbies", { scroll: false });
      }
    },
    [router],
  );

  React.useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      toast.success(state.success);
      handleOpenChange(false);
      router.refresh();
    } else if (state?.error) {
      toast.error(state.error);
    }
  }, [state, toast, router, handleOpenChange]);

  return (
    <>
      {showTrigger ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="h-11 md:h-8"
        >
          <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Log today&apos;s screen time
        </Button>
      ) : null}
      <ResponsiveSheet
        open={open}
        onOpenChange={handleOpenChange}
        title="Log today's screen time"
        description="Copy today's numbers from Digital Wellbeing or Screen Time."
      >
        {trackers.length === 0 ? (
          <p className="text-[13px] leading-relaxed text-text-muted">
            No screen-time trackers yet. Add them from Hobbies first.
          </p>
        ) : (
          <form ref={formRef} action={formAction} className="space-y-4">
            <p className="rounded-md bg-bg-subtle px-3 py-2 text-[12px] leading-relaxed text-text-muted">
              On Android open Settings → Digital Wellbeing → Dashboard. On iPhone open Settings →
              Screen Time. Copy each app&apos;s time for today, then save.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-screen-time-date`}>Date</Label>
              <Input
                id={`${uid}-screen-time-date`}
                name="date"
                type="date"
                defaultValue={today}
                required
                disabled={pending}
                className="sm:max-w-[220px]"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {trackers.map((tracker) => {
                const unitSuffix = tracker.unit ? ` (${tracker.unit})` : "";
                return (
                  <div key={tracker.id} className="space-y-1.5">
                    <Label htmlFor={`${uid}-screen-time-${tracker.id}`}>
                      {tracker.name}
                      {unitSuffix}
                    </Label>
                    <Input
                      id={`${uid}-screen-time-${tracker.id}`}
                      name={`value_${tracker.id}`}
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="0"
                      disabled={pending}
                      className="tabular-nums"
                    />
                    {tracker.targetValue != null && tracker.targetValue > 0 ? (
                      <p className="text-[12px] text-text-muted">
                        Daily limit: {formatValue(tracker.targetValue)}
                        {tracker.unit ? ` ${tracker.unit}` : ""}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <p className="text-[12px] leading-snug text-text-muted">
              Leave a field blank to keep its existing entry for that day. Saving replaces the
              logged value for the chosen date.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save screen time"}
              </Button>
              {state?.error ? (
                <p role="alert" className="text-[12px] text-danger">
                  {state.error}
                </p>
              ) : null}
            </div>
          </form>
        )}
      </ResponsiveSheet>
    </>
  );
}
