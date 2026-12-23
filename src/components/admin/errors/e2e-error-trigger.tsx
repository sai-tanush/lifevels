"use client";

import { Button } from "@/components/ui/button";

export function E2EClientErrorTrigger() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="e2e-trigger-client-error"
        onClick={() => {
          window.setTimeout(() => {
            throw new Error("E2E client error boom");
          }, 0);
        }}
      >
        Trigger client error
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="e2e-trigger-unhandled-rejection"
        onClick={() => {
          window.setTimeout(() => {
            void Promise.reject(new Error("E2E unhandled rejection boom"));
          }, 0);
        }}
      >
        Trigger unhandled rejection
      </Button>
    </div>
  );
}
