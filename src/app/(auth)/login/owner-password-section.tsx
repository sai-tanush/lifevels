"use client";

import * as React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { OwnerPasswordForm } from "./owner-password-form";

export function OwnerPasswordSection({ next }: { next: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="border-t border-border pt-4">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="owner-password-panel"
        className="flex w-full items-center justify-between gap-2 rounded-md py-1 text-left text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span>Owner password</span>
        {open ? (
          <ChevronUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>
      {open ? (
        <div id="owner-password-panel" className="mt-3">
          <p className="mb-3 text-[12px] leading-snug text-text-muted">
            Fallback sign-in for the owner using the server&rsquo;s APP_PASSWORD.
          </p>
          <OwnerPasswordForm next={next} />
        </div>
      ) : null}
    </div>
  );
}
