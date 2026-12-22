"use client";

import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StartSessionButton() {
  return (
    <Button
      type="button"
      size="sm"
      className="h-11 lg:h-9"
      onClick={() => window.dispatchEvent(new CustomEvent("learning:start-session"))}
    >
      <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      Start session
    </Button>
  );
}
