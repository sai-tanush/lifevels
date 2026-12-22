"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/lifeos/toast";
import { startFreshAction } from "@/app/(onboarding)/welcome/actions";

export function SampleDataBanner() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmText, setConfirmText] = React.useState("");
  const canConfirm = confirmText === "RESET";

  const confirm = async () => {
    setPending(true);
    setError(null);
    const result = await startFreshAction();
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    toast.success("Your planner is fresh again.");
    router.refresh();
  };

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-bg-subtle px-4 py-3 md:mb-10">
        <p className="text-[13px] text-text-muted">{"You're viewing sample data."}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setError(null);
            setConfirmText("");
            setOpen(true);
          }}
        >
          Start fresh
        </Button>
      </div>
      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next);
        }}
        title="Start fresh"
        description="This removes the sample planner and resets your data to the first-boot state."
      >
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-text">
            This removes everything in your planner, including anything you added since,
            connected integrations (Calendar, Strava, Gmail) and reminders.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="start-fresh-confirm">Type RESET to confirm</Label>
            <Input
              id="start-fresh-confirm"
              value={confirmText}
              autoComplete="off"
              disabled={pending}
              onChange={(event) => setConfirmText(event.target.value)}
            />
          </div>
          {error ? (
            <p role="alert" className="text-[13px] text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirm}
              disabled={pending || !canConfirm}
            >
              {pending ? "Resetting…" : "Remove everything"}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </>
  );
}
