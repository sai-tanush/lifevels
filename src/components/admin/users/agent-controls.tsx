"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AGENT_DAILY_CAP_MAX } from "@/lib/agent-models";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  setUserAgentAutoApplyOffAction,
  setUserAgentDailyCapAction,
} from "@/server/admin/users/actions";
import { ConfirmAction } from "./confirm-action";

export function AgentControls({
  userId,
  email,
  autoApplyOff,
  dailyCap,
}: {
  userId: string;
  email: string;
  autoApplyOff: boolean;
  dailyCap: number | null;
}) {
  const router = useRouter();
  const [capOpen, setCapOpen] = React.useState(false);
  const [capValue, setCapValue] = React.useState(dailyCap === null ? "" : String(dailyCap));
  const [capPending, setCapPending] = React.useState(false);
  const [capError, setCapError] = React.useState<string | null>(null);
  const [capDone, setCapDone] = React.useState<string | null>(null);

  React.useEffect(() => {
    setCapValue(dailyCap === null ? "" : String(dailyCap));
  }, [dailyCap]);

  async function saveCap(next: number | null) {
    setCapError(null);
    if (next !== null) {
      if (!Number.isInteger(next) || next < 1 || next > AGENT_DAILY_CAP_MAX) {
        setCapError(`Set a daily cap between 1 and ${AGENT_DAILY_CAP_MAX}.`);
        return;
      }
    }
    setCapPending(true);
    try {
      const result = await setUserAgentDailyCapAction({ userId, dailyCap: next });
      if (result.ok) {
        setCapDone(
          next === null
            ? "Cap override removed. Their own setting applies."
            : `Daily cap set to ${next} calls.`,
        );
        setCapOpen(false);
        router.refresh();
      } else {
        setCapError(result.error ?? "Couldn't save the daily cap. Try again.");
      }
    } catch {
      setCapError("Couldn't save the daily cap. Try again.");
    } finally {
      setCapPending(false);
    }
  }

  const parsedCap = Number(capValue);
  const capValid = capValue.trim() !== "" && Number.isInteger(parsedCap) && parsedCap >= 1 && parsedCap <= AGENT_DAILY_CAP_MAX;

  return (
    <div className="divide-y divide-border">
      <div className="flex flex-col gap-2 py-3 first:pt-0 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-text">Agent auto-apply</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
            {autoApplyOff
              ? "Auto-apply is forced off by an admin override. The agent asks before every change."
              : "The user's own auto-apply setting is active for their account."}
          </p>
        </div>
        <div className="shrink-0">
          {autoApplyOff ? (
            <ConfirmAction
              triggerLabel="Turn auto-apply back on"
              title={`Allow auto-apply for ${email}?`}
              description="Clears the admin override."
              effect="The user's own auto-apply setting applies again. If they enabled auto-apply, the agent can apply their allowed tools without asking."
              confirmLabel="Turn back on"
              successMessage="Admin override cleared."
              testId="admin-agent-auto-apply-on"
              onConfirm={() => setUserAgentAutoApplyOffAction({ userId, off: false })}
            />
          ) : (
            <ConfirmAction
              triggerLabel="Turn off auto-apply"
              title={`Turn off agent auto-apply for ${email}?`}
              description="Forces auto-apply off for this user."
              effect="The agent will ask before every change in their account, even if they enabled auto-apply. Money tools always ask anyway. They can still approve each proposal."
              confirmLabel="Turn off auto-apply"
              successMessage="Auto-apply is forced off."
              testId="admin-agent-auto-apply-off"
              onConfirm={() => setUserAgentAutoApplyOffAction({ userId, off: true })}
            />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 py-3 last:pb-0 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-text">Daily agent call cap</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-text-muted">
            {dailyCap === null
              ? "Using the user's own daily cap setting."
              : `Admin override: ${dailyCap} model calls per day (user's own setting is ignored).`}
          </p>
          {capDone ? (
            <p role="status" className="mt-1 text-[12px] text-text-muted">
              {capDone}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="admin-agent-cap-open"
            onClick={() => {
              setCapError(null);
              setCapDone(null);
              setCapValue(dailyCap === null ? "" : String(dailyCap));
              setCapOpen(true);
            }}
          >
            Set daily cap
          </Button>
          {dailyCap !== null ? (
            <ConfirmAction
              triggerLabel="Remove override"
              title={`Remove the daily cap override for ${email}?`}
              description="Their own setting applies again."
              effect="The admin cap is removed. The user's own daily agent cap takes effect immediately."
              confirmLabel="Remove override"
              successMessage="Cap override removed."
              testId="admin-agent-cap-clear"
              onConfirm={() => setUserAgentDailyCapAction({ userId, dailyCap: null })}
            />
          ) : null}
        </div>
      </div>

      <ResponsiveSheet
        open={capOpen}
        onOpenChange={(next) => {
          if (capPending) return;
          setCapOpen(next);
          if (!next) setCapError(null);
        }}
        title={`Set daily cap for ${email}`}
        description="Limits how many model calls the agent can make per day."
      >
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-text-muted">
            The cap applies to every agent chat, check-in and API turn for this user today and
            each day after. When reached, the agent says the cap is used up. Enter a number from
            1 to {AGENT_DAILY_CAP_MAX}.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="admin-agent-daily-cap">Daily cap</Label>
            <Input
              id="admin-agent-daily-cap"
              type="number"
              inputMode="numeric"
              min={1}
              max={AGENT_DAILY_CAP_MAX}
              step={1}
              value={capValue}
              onChange={(event) => setCapValue(event.target.value)}
              placeholder="e.g. 50"
              disabled={capPending}
              aria-invalid={capError ? true : undefined}
              aria-describedby={capError ? "admin-agent-daily-cap-error" : undefined}
            />
            <p className="text-[12px] text-text-muted">
              Currently: {dailyCap === null ? "their own setting" : `${dailyCap} calls a day`}.
            </p>
          </div>
          {capError ? (
            <p id="admin-agent-daily-cap-error" role="alert" className="text-[13px] leading-snug text-danger">
              {capError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={capPending}
              onClick={() => setCapOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={capPending || !capValid}
              data-testid="admin-agent-cap-save"
              onClick={() => saveCap(parsedCap)}
            >
              {capPending ? "Saving…" : "Set cap"}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
