"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "error" | "undo";
export type ToastPlacement = "default" | "raised";

type ToastOptions = { placement?: ToastPlacement };

type ToastInput = {
  message: string;
  variant?: ToastVariant;
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
  placement?: ToastPlacement;
};

type ActiveToast = Required<Pick<ToastInput, "message" | "variant">> & {
  id: number;
  actionLabel?: string;
  onAction?: () => void;
  duration: number;
  placement: ToastPlacement;
};

type ToastContextValue = {
  toast: (input: ToastInput) => void;
  success: (message: string, options?: ToastOptions) => void;
  error: (message: string, options?: ToastOptions) => void;
  undo: (message: string, onUndo: () => void, options?: ToastOptions) => void;
  dismiss: () => void;
};

const noop = () => {};
const fallbackToast: ToastContextValue = {
  toast: noop,
  success: noop,
  error: noop,
  undo: noop,
  dismiss: noop,
};

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  return React.useContext(ToastContext) ?? fallbackToast;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = React.useState<ActiveToast | null>(null);
  const nextId = React.useRef(1);
  const timerRef = React.useRef<number | null>(null);

  const dismiss = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setActive(null);
  }, []);

  const toast = React.useCallback((input: ToastInput) => {
    const variant = input.variant ?? "success";
    const duration = input.duration ?? (input.actionLabel || variant === "undo" ? 7000 : 4000);
    setActive({
      id: nextId.current++,
      message: input.message,
      variant,
      actionLabel: input.actionLabel,
      onAction: input.onAction,
      duration,
      placement: input.placement ?? "default",
    });
  }, []);

  const success = React.useCallback(
    (message: string, options?: ToastOptions) => toast({ message, variant: "success", ...options }),
    [toast],
  );
  const error = React.useCallback(
    (message: string, options?: ToastOptions) => toast({ message, variant: "error", ...options }),
    [toast],
  );
  const undo = React.useCallback(
    (message: string, onUndo: () => void, options?: ToastOptions) =>
      toast({
        message,
        variant: "undo",
        actionLabel: "Undo",
        onAction: onUndo,
        duration: 7000,
        ...options,
      }),
    [toast],
  );

  React.useEffect(() => {
    if (!active) return;
    timerRef.current = window.setTimeout(dismiss, active.duration);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [active, dismiss]);

  const value = React.useMemo<ToastContextValue>(
    () => ({ toast, success, error, undo, dismiss }),
    [toast, success, error, undo, dismiss],
  );

  const Icon =
    active?.variant === "error" ? AlertCircle : active?.variant === "undo" ? Undo2 : CheckCircle2;

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className={cn(
          "pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-4 md:inset-x-auto md:right-6 md:justify-end md:px-0",
          active?.placement === "raised"
            ? "bottom-[calc(8.5rem+env(safe-area-inset-bottom))] md:bottom-6"
            : "bottom-[calc(84px+env(safe-area-inset-bottom))] md:bottom-6",
        )}
        aria-live="polite"
        aria-atomic="true"
      >
        {active ? (
          <div
            key={active.id}
            role={active.variant === "error" ? "alert" : "status"}
            className="toast-enter pointer-events-auto flex max-w-[min(380px,calc(100vw-32px))] items-center gap-2.5 rounded-lg border border-border bg-bg px-3.5 py-2.5 text-[13px] leading-snug text-text shadow-[var(--shadow-popover)]"
          >
            <Icon
              className={cn(
                "h-4 w-4 shrink-0",
                active.variant === "error"
                  ? "text-danger"
                  : active.variant === "undo"
                    ? "text-text-muted"
                    : "text-success",
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">{active.message}</span>
            {active.actionLabel && active.onAction ? (
              <button
                type="button"
                onClick={() => {
                  const action = active.onAction;
                  dismiss();
                  action?.();
                }}
                className="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[13px] font-medium text-accent-text transition-colors duration-150 ease-out hover:bg-bg-subtle"
              >
                {active.actionLabel}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={dismiss}
              className="-mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-subtle hover:text-text lg:h-8 lg:w-8"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
