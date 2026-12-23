"use client";

import * as React from "react";
import { ReAuthDialog } from "@/components/admin/re-auth-dialog";

/** Opens the shared recent-auth prompt when a destructive admin action needs it. */
export function ReauthMount({
  open,
  onOpenChange,
  hasPassword,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
}) {
  if (!open) return null;
  return (
    <ReAuthDialog
      hasPassword={hasPassword}
      open={open}
      onOpenChange={onOpenChange}
      trigger={<span className="hidden" />}
    />
  );
}
