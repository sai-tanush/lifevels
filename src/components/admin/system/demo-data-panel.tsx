"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { loadDemoDataAction, removeDemoDataAction } from "@/app/(admin)/admin/system/actions";
import { ADMIN_DEMO_MEMBER_COUNT } from "@/lib/admin-demo";
import { ReAuthDialog } from "@/components/admin/re-auth-dialog";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type DemoPanelStatus = {
  loaded: boolean;
  counts: {
    users: number;
    loginEvents: number;
    activityEvents: number;
    appErrors: number;
    agentRuns: number;
    emailOutbox: number;
  };
};

function DemoConfirmButton({
  kind,
  hasPassword,
  triggerLabel,
  triggerTestId,
  title,
  description,
  effect,
  confirmLabel,
  successMessage,
  disabled = false,
  destructive = false,
}: {
  kind: "load" | "remove";
  hasPassword: boolean;
  triggerLabel: string;
  triggerTestId: string;
  title: string;
  description: string;
  effect: string;
  confirmLabel: string;
  successMessage: string;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = React.useState(false);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const data = new FormData();
      data.set("confirm", kind);
      const result =
        kind === "load"
          ? await loadDemoDataAction(undefined, data)
          : await removeDemoDataAction(undefined, data);
      if (result.ok) {
        setDone(result.message ?? successMessage);
        setOpen(false);
        router.refresh();
      } else if (result.needsReauth) {
        setOpen(false);
        setReauthOpen(true);
        setError(result.error ?? "Confirm it's you to make this change.");
      } else {
        setError(result.error ?? "Something went wrong. Try again.");
      }
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={destructive ? "destructive" : "outline"}
          size="sm"
          disabled={disabled}
          data-testid={triggerTestId}
          onClick={() => {
            setError(null);
            setDone(null);
            setOpen(true);
          }}
        >
          {triggerLabel}
        </Button>
        {done ? (
          <span role="status" className="text-[12px] leading-snug text-text-muted">
            {done}
          </span>
        ) : null}
      </div>
      {error && !open ? (
        <span role="alert" className="max-w-[420px] text-[12px] leading-snug text-danger">
          {error}
        </span>
      ) : null}
      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (!next) setError(null);
        }}
        title={title}
        description={description}
      >
        <div className="space-y-3">
          <p
            className="text-[13px] leading-relaxed text-text-muted"
            data-testid="demo-confirm-effect"
          >
            {effect}
          </p>
          {error ? (
            <p role="alert" className="text-[13px] leading-snug text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={destructive ? "destructive" : "default"}
              size="sm"
              disabled={pending}
              data-testid={`system-demo-${kind}-confirm`}
              onClick={submit}
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
      <ReAuthDialog
        hasPassword={hasPassword}
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        title="Confirm it's you"
        description="Loading or removing demo data needs a fresh sign-in from the last 10 minutes."
        trigger={<span className="hidden" />}
      />
    </div>
  );
}

export function DemoDataPanel({
  status,
  hasPassword,
}: {
  status: DemoPanelStatus;
  hasPassword: boolean;
}) {
  const { loaded, counts } = status;
  return (
    <div
      className="rounded-lg border border-border bg-bg-subtle p-4"
      data-testid="system-demo-panel"
      id="demo-data"
    >
      <div className="flex flex-col gap-4 @min-[760px]:flex-row @min-[760px]:items-start @min-[760px]:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              className={cn(
                "border",
                loaded
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-border bg-bg text-text-muted",
              )}
              data-testid="system-demo-badge"
            >
              {loaded ? "Loaded" : "Not loaded"}
            </Badge>
            <span
              className="text-[12px] font-medium text-warning"
              data-testid="system-demo-warning"
            >
              For testing only, remove before launch
            </span>
          </div>
          <p
            className="text-[13px] leading-relaxed text-text-muted"
            data-testid="system-demo-status"
          >
            {loaded
              ? `Loaded — ${counts.users} sample members, ${counts.activityEvents} activity events, ${counts.loginEvents} sign-ins, ${counts.appErrors} error groups, ${counts.agentRuns} agent runs and ${counts.emailOutbox} email outbox rows. Demo rows live only in the system database.`
              : "No demo data is loaded. Demo rows are written only to the system database and tagged for exact removal."}
          </p>
          <p className="text-[12px] leading-snug text-text-muted">
            Sample members use the reserved .invalid email domain, have no credentials or database
            files, and are skipped by per-user jobs, backups, MAX_USERS and the email sender.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start gap-2">
          <DemoConfirmButton
            kind="load"
            hasPassword={hasPassword}
            triggerLabel="Load demo data"
            triggerTestId="system-demo-load"
            title="Load demo data?"
            description="Adds a clearly marked sample set for exploring and testing the admin."
            effect={`Adds ${ADMIN_DEMO_MEMBER_COUNT} sample members and their activity. Real accounts are never touched.`}
            confirmLabel="Load demo data"
            successMessage="Demo data loaded."
          />
          <DemoConfirmButton
            kind="remove"
            hasPassword={hasPassword}
            triggerLabel="Remove demo data"
            triggerTestId="system-demo-remove"
            title="Remove demo data?"
            description="Deletes only the demo-tagged sample rows."
            effect={`Removes all ${ADMIN_DEMO_MEMBER_COUNT} sample members and every row tagged as demo data. Real accounts and their data are never touched.`}
            confirmLabel="Remove demo data"
            successMessage="Demo data removed."
            disabled={!loaded}
            destructive
          />
        </div>
      </div>
    </div>
  );
}

export function DemoHintCard({ hasPassword }: { hasPassword: boolean }) {
  return (
    <div
      className="mb-5 flex flex-col gap-3 rounded-lg border border-border bg-bg-subtle p-4 @min-[620px]:flex-row @min-[620px]:items-center @min-[620px]:justify-between"
      data-testid="admin-demo-hint"
    >
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-text">No real users yet</p>
        <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
          Load a clearly marked sample set to see the overview, users, activity, errors and agent
          logs populated. For testing only — remove it before launch.
        </p>
      </div>
      <div className="shrink-0">
        <DemoConfirmButton
          kind="load"
          hasPassword={hasPassword}
          triggerLabel="Load demo data"
          triggerTestId="admin-demo-hint-load"
          title="Load demo data?"
          description="Adds a clearly marked sample set for exploring and testing the admin."
          effect={`Adds ${ADMIN_DEMO_MEMBER_COUNT} sample members and their activity. Real accounts are never touched.`}
          confirmLabel="Load demo data"
          successMessage="Demo data loaded."
        />
      </div>
    </div>
  );
}
