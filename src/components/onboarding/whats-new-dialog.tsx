"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { BellRing, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dismissWhatsNewAction } from "@/server/actions/onboarding-tours";

export function WhatsNewDialog({
  version,
  items,
}: {
  version: string;
  items: string[];
}) {
  const [open, setOpen] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    try {
      if (window.sessionStorage.getItem("planner:whatsnew-shown") === "1") return;
      window.sessionStorage.setItem("planner:whatsnew-shown", "1");
    } catch {
      // ignore unavailable storage
    }
    setOpen(true);
  }, []);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next && !dismissed) {
      setDismissed(true);
      void dismissWhatsNewAction(version);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange} modal={false}>
      <Dialog.Portal>
        <Dialog.Content className="menu-surface fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[60] rounded-lg border border-border bg-bg p-4 text-text shadow-[var(--shadow-dialog)] outline-none md:inset-x-auto md:bottom-6 md:right-6 md:w-[360px] md:p-5">
          <div className="flex items-start gap-3">
            <BellRing
              className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                What&apos;s new in Lifevels
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[12px] text-text-muted">
                Version {version}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8 lg:w-8"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <ul className="mt-3 space-y-2">
            {items.map((item) => (
              <li key={item} className="text-pretty text-[13px] leading-relaxed text-text">
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end">
            <Button
              type="button"
              size="sm"
              onClick={() => handleOpenChange(false)}
              className="h-11 lg:h-8"
            >
              Got it
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
