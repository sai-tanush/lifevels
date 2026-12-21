"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TIMEZONE_OPTIONS } from "@/lib/timezones";
import { useRouter } from "next/navigation";
import { updatePreferencesAction } from "./actions";

export function PreferencesForm({
  timezone,
  hunterEnabled = true,
}: {
  timezone: string;
  hunterEnabled?: boolean;
}) {
  const router = useRouter();
  const [state, formAction, pending] = React.useActionState(updatePreferencesAction, undefined);

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state?.success, router]);

  return (
    <form action={formAction} className="space-y-5">
      <div className="grid gap-4 @min-[560px]:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="timezone">Timezone</Label>
          <NativeSelect id="timezone" name="timezone" defaultValue={timezone} disabled={pending}>
            {TIMEZONE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
          <p className="text-[12px] text-text-muted">
            Dates, today and year progress are computed in this timezone.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="weekStart">Week starts on</Label>
          <NativeSelect id="weekStart" name="weekStart" defaultValue="1" disabled>
            <option value="1">Monday</option>
          </NativeSelect>
          <p className="text-[12px] text-text-muted">Weeks run Monday to Sunday (ISO 8601).</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="currency">Currency</Label>
          <Input
            id="currency"
            name="currency"
            value="INR (₹)"
            readOnly
            disabled
            className="tabular-nums"
          />
          <p className="text-[12px] text-text-muted">
            Amounts are stored in paise and shown with Indian digit grouping.
          </p>
        </div>
      </div>

      <div className="border-t border-border pt-4">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[13px] text-text">
          <input
            type="checkbox"
            name="hunterEnabled"
            defaultChecked={hunterEnabled}
            disabled={pending}
            className="mt-0.5 h-4 w-4 accent-[var(--accent-solid)]"
          />
          <span>
            <span className="block font-medium">Hunter System</span>
            <span className="block text-[12px] text-text-muted">
              Gym, quests, XP and ranks. Turn off to hide Gym from navigation and the dashboard.
            </span>
          </span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save preferences"}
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
