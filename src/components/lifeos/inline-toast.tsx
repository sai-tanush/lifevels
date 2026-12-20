"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastState =
  | {
      id: number;
      message: string;
      tone?: "default" | "error";
      actionLabel?: string;
      onAction?: () => void;
    }
  | null;

export function Toast({
  toast,
  onDismiss,
  className,
}: {
  toast: ToastState;
  onDismiss: () => void;
  className?: string;
}) {
  React.useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, toast.actionLabel ? 7000 : 4000);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast || typeof document === "undefined") return null;
  return createPortal(
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      className={cn(
        "fixed bottom-20 left-1/2 z-[60] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3 rounded-lg border border-border bg-bg px-3.5 py-2.5 text-[13px] text-text shadow-[var(--shadow-popover)] md:bottom-6",
        className,
      )}
    >
      <span className={toast.tone === "error" ? "text-danger" : undefined}>{toast.message}</span>
      {toast.actionLabel && toast.onAction ? (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss();
          }}
          className="shrink-0 font-medium text-accent underline-offset-4 hover:underline"
        >
          {toast.actionLabel}
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}

export function useToast() {
  const [toast, setToast] = React.useState<ToastState>(null);
  const nextId = React.useRef(1);
  const show = React.useCallback((input: Omit<NonNullable<ToastState>, "id">) => {
    setToast({ ...input, id: nextId.current++ });
  }, []);
  const dismiss = React.useCallback(() => setToast(null), []);
  return { toast, show, dismiss };
}
