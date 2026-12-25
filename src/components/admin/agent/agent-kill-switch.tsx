"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AGENT_DISABLED_MESSAGE } from "@/lib/agent-kill-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ReAuthDialog } from "@/components/admin/re-auth-dialog";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { setAgentKillSwitchAction } from "@/app/(admin)/admin/agent-logs/actions";

export function AgentKillSwitch({
  enabled,
  reauth,
  recentAuth,
}: {
  enabled: boolean;
  reauth: ReauthFlags;
  recentAuth: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = React.useState(enabled);
  const [error, setError] = React.useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!pending) setCurrent(enabled);
  }, [enabled, pending]);

  function handleChange(next: boolean) {
    if (!recentAuth || pending) return;
    setError(null);
    setNeedsReauth(false);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("enabled", next ? "true" : "false");
      const result = await setAgentKillSwitchAction(undefined, formData);
      if (result.ok) {
        setCurrent(result.enabled ?? next);
        router.refresh();
      } else {
        setError(result.error ?? "Could not change the kill switch.");
        setNeedsReauth(Boolean(result.needsReauth));
      }
    });
  }

  return (
    <div
      className="rounded-lg border border-border px-4 py-4"
      data-testid="agent-kill-switch-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[14px] font-medium text-text">Global assistant kill switch</p>
            <Badge className={current ? "text-danger" : "text-success"}>
              {current ? "Assistant off" : "Assistant on"}
            </Badge>
          </div>
          <p className="mt-1 max-w-[620px] text-[13px] leading-relaxed text-text-muted">
            {current
              ? AGENT_DISABLED_MESSAGE
              : "Chat, /api/v1 and MCP work normally. Turning this off blocks every entry point for every user."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Switch
            checked={current}
            onCheckedChange={handleChange}
            ariaLabel="Global kill switch"
            disabled={!recentAuth || pending}
            title={
              recentAuth
                ? "Turn the assistant on or off"
                : "Confirm it's you before changing the kill switch"
            }
          />
        </div>
      </div>

      {current ? (
        <p
          role="status"
          data-testid="agent-kill-switch-message"
          className="mt-3 rounded-md bg-bg-muted px-3 py-2 text-[13px] text-text"
        >
          {AGENT_DISABLED_MESSAGE}
        </p>
      ) : null}

      {!recentAuth ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ReAuthDialog
            {...reauth}
            trigger={
              <Button type="button" variant="outline" size="sm">
                Confirm it&rsquo;s you
              </Button>
            }
            description="Changing the assistant kill switch needs a sign-in from the last 10 minutes."
          />
          <span className="text-[12px] text-text-muted">
            Confirm it&rsquo;s you to change the switch.
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
          {needsReauth ? (
            <ReAuthDialog
              {...reauth}
              trigger={
                <Button type="button" variant="outline" size="sm">
                  Confirm it&rsquo;s you
                </Button>
              }
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
