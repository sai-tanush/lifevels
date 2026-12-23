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
  dismissible = true,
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
  /** Turn off for steps that must not be dismissed (e.g. a token shown once). */
  dismissible?: boolean;
  className?: string;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const [viewport, setViewport] = React.useState<{
    height: number;
    top: number;
    innerHeight: number;
  } | null>(null);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) {
      setViewport(null);
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      if (!vv || window.matchMedia("(min-width: 768px)").matches) {
        setViewport(null);
        return;
      }
      setViewport({
        height: Math.round(vv.height),
        top: Math.round(vv.offsetTop),
        innerHeight: window.innerHeight,
      });
    };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open]);

  const sheetStyle: React.CSSProperties | undefined = viewport
    ? {
        maxHeight: Math.max(240, Math.round(viewport.height * 0.9)),
        bottom: Math.max(0, viewport.innerHeight - (viewport.top + viewport.height)),
      }
    : undefined;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !dismissible) return;
        setOpen(next);
      }}
    >
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-panel fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content
          style={sheetStyle}
          onEscapeKeyDown={(event) => {
            if (!dismissible) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (!dismissible) event.preventDefault();
          }}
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
            {dismissible ? (
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close"
                  className="-me-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-9 lg:w-9"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </Dialog.Close>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:px-5 md:pb-5">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
