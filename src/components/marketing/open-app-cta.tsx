"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Magnetic } from "@/components/marketing/chrome-motion";

export const OPEN_APP_CLIMB_START = "openapp:climb-start";
export const OPEN_APP_CLIMB_COMPLETE = "openapp:climb-complete";
export const OPEN_APP_CLIMB_END = "openapp:climb-end";

type OpenAppCtaSize = "sm" | "default" | "lg";
type OpenAppCtaVariant = "default" | "outline" | "secondary" | "ghost";

type OpenAppCtaProps = {
  size?: OpenAppCtaSize;
  variant?: OpenAppCtaVariant;
  className?: string;
  testId?: string;
  label?: string;
  climbStair?: boolean;
};

function emit(name: string) {
  window.dispatchEvent(new Event(name));
}

export function OpenAppCta({
  size = "lg",
  variant = "default",
  className,
  testId,
  label = "Open Lifevels",
  climbStair = false,
}: OpenAppCtaProps) {
  const hoverRef = React.useRef(false);
  const focusRef = React.useRef(false);
  const activeRef = React.useRef(false);

  const startClimb = () => {
    if (!climbStair || activeRef.current) return;
    activeRef.current = true;
    emit(OPEN_APP_CLIMB_START);
  };

  const endClimb = () => {
    if (!climbStair || !activeRef.current) return;
    if (hoverRef.current || focusRef.current) return;
    activeRef.current = false;
    emit(OPEN_APP_CLIMB_END);
  };

  const completeClimb = () => {
    if (!climbStair) return;
    activeRef.current = true;
    emit(OPEN_APP_CLIMB_COMPLETE);
  };

  return (
    <Button asChild size={size} variant={variant} className={className}>
      <Link
        href="/dashboard"
        data-testid={testId}
        data-open-app-cta=""
        onPointerEnter={
          climbStair
            ? () => {
                hoverRef.current = true;
                startClimb();
              }
            : undefined
        }
        onPointerLeave={
          climbStair
            ? () => {
                hoverRef.current = false;
                endClimb();
              }
            : undefined
        }
        onFocus={
          climbStair
            ? () => {
                focusRef.current = true;
                startClimb();
              }
            : undefined
        }
        onBlur={
          climbStair
            ? () => {
                focusRef.current = false;
                endClimb();
              }
            : undefined
        }
        onPointerDown={
          climbStair
            ? (event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                completeClimb();
              }
            : undefined
        }
        onKeyDown={
          climbStair
            ? (event) => {
                if (event.key === "Enter") completeClimb();
              }
            : undefined
        }
      >
        <svg
          data-open-app-icon
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-4 w-4 shrink-0"
        >
          <rect data-cta-step x="3" y="15" width="6" height="6" />
          <rect data-cta-step x="9" y="9" width="6" height="6" />
          <rect data-cta-step x="15" y="3" width="6" height="6" />
        </svg>
        <span>{label}</span>
      </Link>
    </Button>
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'input:not([type="hidden"]), textarea, select, [contenteditable="true"], [contenteditable=""]',
      ),
    )
  );
}

export function FloatingOpenApp() {
  const [visible, setVisible] = React.useState(false);
  const stateRef = React.useRef({ heroOut: false, endVisible: false, inputFocused: false });

  React.useEffect(() => {
    const heroCta = document.querySelector<HTMLElement>("[data-dock-hero-cta]");
    const endTargets = [
      document.getElementById("faq"),
      document.getElementById("waitlist"),
      document.querySelector<HTMLElement>("footer"),
    ].filter((target): target is HTMLElement => Boolean(target));

    const sync = () => {
      const { heroOut, endVisible, inputFocused } = stateRef.current;
      const next = heroOut && !endVisible && !inputFocused;
      setVisible((previous) => (previous === next ? previous : next));
    };

    const heroObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          stateRef.current.heroOut = !entry.isIntersecting;
          sync();
        }
      },
      { threshold: 0 },
    );
    if (heroCta) heroObserver.observe(heroCta);
    else stateRef.current.heroOut = true;

    const endState = new Map<Element, boolean>();
    const endObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          endState.set(entry.target, entry.isIntersecting);
        }
        stateRef.current.endVisible = Array.from(endState.values()).some(Boolean);
        sync();
      },
      { threshold: 0 },
    );
    for (const target of endTargets) endObserver.observe(target);

    stateRef.current.inputFocused = isEditableTarget(document.activeElement);
    const onFocusIn = (event: FocusEvent) => {
      if (!isEditableTarget(event.target)) return;
      stateRef.current.inputFocused = true;
      sync();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!stateRef.current.inputFocused || isEditableTarget(event.relatedTarget)) return;
      stateRef.current.inputFocused = false;
      sync();
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    return () => {
      heroObserver.disconnect();
      endObserver.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <div className="open-app-dock-wrap pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 sm:px-6">
      <nav
        aria-label="Open Lifevels"
        aria-hidden={visible ? undefined : true}
        inert={!visible}
        data-testid="open-app-dock"
        data-visible={visible ? "true" : "false"}
        className="open-app-dock w-full sm:w-auto"
      >
        <Magnetic className="flex w-full sm:inline-flex sm:w-auto">
          <OpenAppCta
            size="lg"
            testId="open-app-dock-cta"
            className="h-12 w-full rounded-xl px-5 text-[14px] shadow-[var(--shadow-popover)] sm:w-auto sm:rounded-full"
          />
        </Magnetic>
      </nav>
    </div>
  );
}
