"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BodyLogTrigger({
  label = "Log today's metrics",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <Button
      type="button"
      size="sm"
      className={className}
      onClick={() => window.dispatchEvent(new CustomEvent("body:log-open"))}
    >
      <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      {label}
    </Button>
  );
}
