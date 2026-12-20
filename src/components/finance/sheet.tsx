"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Responsive sheet: bottom sheet on mobile (with drag handle, 90dvh cap and
 * safe-area padding) and a centered dialog on desktop. Radix Dialog handles
 * focus trapping, Escape and scroll locking.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  contentClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  contentClassName?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-panel fixed inset-0 z-50 bg-black/30" />
        <Dialog.Content
          className={cn(
            "sheet-panel fixed z-50 flex flex-col border border-border bg-bg shadow-[var(--shadow-popover)] focus:outline-none",
            "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-xl border-x-0 border-b-0 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2",
            "md:inset-auto md:left-1/2 md:top-1/2 md:w-[min(560px,calc(100vw-2rem))] md:max-h-[85dvh] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-lg md:border md:p-5",
            contentClassName,
          )}
        >
          <div
            className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-border md:hidden"
            aria-hidden="true"
          />
          <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-text">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-0.5 text-[12px] text-text-muted">
                  {description}
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:h-8 md:w-8"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
