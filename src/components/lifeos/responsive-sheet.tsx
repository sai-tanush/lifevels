"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A single creation/edit surface that renders as a bottom sheet on mobile
 * (slides up, drag handle, safe-area padding, max 90dvh) and a centered
 * dialog on desktop. Built on Radix Dialog so focus, Esc and scroll locking
 * come for free.
 */
export function ResponsiveSheet({
  trigger,
  leading,
  title,
  description,
  children,
  open: controlledOpen,
  onOpenChange,
  className,
}: {
  /** Optional trigger element; pass a button/link so Radix can wire aria props. */
  trigger?: React.ReactNode;
  /** Optional control rendered before the title, e.g. a back button. */
  leading?: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-panel fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content
          onOpenAutoFocus={() => {
            lastFocusedRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            lastFocusedRef.current?.focus();
          }}
          className={cn(
            "responsive-sheet-content fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col border-t border-border bg-bg text-text shadow-[var(--shadow-dialog)] outline-none md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:max-h-[85dvh] md:w-[calc(100vw-2rem)] md:max-w-[560px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-lg md:border md:pb-0",
            className,
          )}
        >
          <div className="flex shrink-0 justify-center pt-2 md:hidden" aria-hidden="true">
            <span className="h-1 w-9 rounded-full bg-border" />
          </div>
          <div className="flex shrink-0 items-start gap-3 px-4 pb-3 pt-2 md:px-5 md:pb-3 md:pt-4">
            <div className="flex min-w-0 flex-1 items-start gap-1">
              {leading ? <div className="shrink-0">{leading}</div> : null}
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                  {title}
                </Dialog.Title>
                {description ? (
                  <Dialog.Description className="mt-0.5 text-[13px] leading-snug text-text-muted">
                    {description}
                  </Dialog.Description>
                ) : null}
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-9 lg:w-9"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:px-5 md:pb-5">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
