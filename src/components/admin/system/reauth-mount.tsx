"use client";

import * as React from "react";
import { ReAuthDialog } from "@/components/admin/re-auth-dialog";
import type { ReauthFlags } from "@/components/admin/re-auth-options";

/** Opens the shared recent-auth prompt when a destructive admin action needs it. */
export function ReauthMount({
  open,
  onOpenChange,
  reauth,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reauth: ReauthFlags;
}) {
  if (!open) return null;
  return (
    <ReAuthDialog
      {...reauth}
      open={open}
      onOpenChange={onOpenChange}
      trigger={<span className="hidden" />}
    />
  );
}
