"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { TrackerCreateForm, type AreaOption } from "./TrackerCreateForm";

export function TrackerCreateButton({
  areas,
  hasBadminton,
  label = "New tracker",
  primary = false,
}: {
  areas: AreaOption[];
  hasBadminton: boolean;
  label?: string;
  primary?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        type="button"
        variant={primary ? "default" : "outline"}
        size="sm"
        onClick={() => setOpen(true)}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {label}
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title="New tracker"
        description="Bool, count, duration or number."
      >
        <TrackerCreateForm
          areas={areas}
          hasBadminton={hasBadminton}
          onDone={() => setOpen(false)}
        />
      </ResponsiveSheet>
    </>
  );
}
