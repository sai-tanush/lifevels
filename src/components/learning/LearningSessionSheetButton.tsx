"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { LearningSessionLogger } from "./LearningSessionLogger";

export function LearningSessionSheetButton({
  fieldId,
  items,
  today,
  className,
}: {
  fieldId: string;
  items: { id: string; title: string }[];
  today: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [autoStart, setAutoStart] = React.useState(false);

  React.useEffect(() => {
    const onStart = () => {
      setAutoStart(true);
      setOpen(true);
    };
    window.addEventListener("learning:start-session", onStart);
    return () => window.removeEventListener("learning:start-session", onStart);
  }, []);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={className}
        onClick={() => {
          setAutoStart(false);
          setOpen(true);
        }}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        Log session
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title="Study session"
        description="Start the timer or log minutes."
      >
        <LearningSessionLogger
          fieldId={fieldId}
          items={items}
          today={today}
          autoStart={autoStart}
        />
      </ResponsiveSheet>
    </>
  );
}
