"use client";

import * as React from "react";
import { BellRing } from "lucide-react";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { Button } from "@/components/ui/button";
import { dismissWhatsNewAction } from "@/server/actions/onboarding-tours";

export function WhatsNewDialog({
  version,
  items,
}: {
  version: string;
  items: string[];
}) {
  const [open, setOpen] = React.useState(true);
  const [dismissed, setDismissed] = React.useState(false);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next && !dismissed) {
      setDismissed(true);
      void dismissWhatsNewAction(version);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="What's new in Planvell"
      description={`Version ${version}`}
    >
      <ul className="space-y-2.5 pb-1">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-text">
            <BellRing
              className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">{item}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button type="button" size="sm" onClick={() => handleOpenChange(false)}>
          Got it
        </Button>
      </div>
    </ResponsiveSheet>
  );
}
