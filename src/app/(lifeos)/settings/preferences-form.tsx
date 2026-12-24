"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { TIMEZONE_VALUES, timezoneOptionGroups } from "@/lib/timezones";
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
  const [hunter, setHunter] = React.useState(hunterEnabled);
  const [timezoneValue, setTimezoneValue] = React.useState(timezone);
  React.useEffect(() => {
    setTimezoneValue(timezone);
  }, [timezone]);
  const timezoneGroups = React.useMemo(
    () =>
      timezoneOptionGroups(
        TIMEZONE_VALUES.includes(timezoneValue)
          ? []
          : [{ value: timezoneValue, label: timezoneValue }],
      ),
    [timezoneValue],
  );

  React.useEffect(() => {
    if (state?.success) router.refresh();
  }, [state?.success, router]);

  return (
    <form action={formAction} className="space-y-6">
      <div className="grid gap-4 @min-[560px]:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="timezone">Timezone</Label>
          <NativeSelect
            id="timezone"
            name="timezone"
            value={timezoneValue}
            onChange={(event) => setTimezoneValue(event.target.value)}
            disabled={pending}
          >
            {timezoneGroups.map((group) => (
              <optgroup key={group.group} label={group.group}>
                {group.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
          <p className="text-[12px] text-text-muted">
            Dates, today and year progress are computed in this timezone.
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-text-muted">Week starts on</p>
          <p className="text-[14px] text-text">Monday</p>
          <p className="text-[12px] text-text-muted">Weeks run Monday to Sunday (ISO 8601).</p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-text-muted">Currency</p>
          <p className="text-[14px] tabular-nums text-text">INR (₹)</p>
          <p className="text-[12px] text-text-muted">
            Amounts are stored in paise and shown with Indian digit grouping.
          </p>
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-5">
        <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
          Modes
        </h2>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-text">Hunter System</p>
            <p className="mt-0.5 text-[12px] text-text-muted">
              Gym, quests, XP and ranks. Turn off to hide Gym from navigation and the dashboard.
            </p>
          </div>
          <Switch
            checked={hunter}
            onCheckedChange={setHunter}
            ariaLabel="Hunter System"
            disabled={pending}
          />
        </div>
        <input type="hidden" name="hunterEnabled" value={hunter ? "true" : ""} />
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
