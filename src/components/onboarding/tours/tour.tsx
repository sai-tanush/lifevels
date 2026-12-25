"use client";

import * as React from "react";
import type { Config, DriveStep, Driver, PopoverDOM } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";
import {
  ONBOARDING_SESSION_KEY,
  START_TOUR_EVENT,
  TOUR_DEFINITIONS,
  TOUR_QUEUE_KEY,
  isTourId,
  nextTourInQueue,
  parseTourQueue,
  tourPathFor,
  tourSeenKey,
  type TourId,
} from "@/lib/tours";
import { markTourAutoStartedAction, markTourSeenAction } from "@/server/actions/onboarding-tours";

function positionMobilePopover(popover: PopoverDOM, driverInstance: Driver) {
  if (typeof window === "undefined" || window.innerWidth >= 640) return;
  const element = driverInstance.getActiveElement();
  const wrapper = popover.wrapper;
  if (!element || element.id === "driver-dummy-element") {
    wrapper.classList.remove("lifevels-tour-top");
    return;
  }
  const rect = element.getBoundingClientRect();
  const cardSpace = 210;
  const nearBottom = rect.bottom > window.innerHeight - cardSpace;
  wrapper.classList.toggle("lifevels-tour-top", nearBottom);
}

export function Tour({ tourId, autoStart }: { tourId: TourId; autoStart: boolean }) {
  const driverRef = React.useRef<Driver | null>(null);
  const markedRef = React.useRef(false);
  const startedRef = React.useRef(false);
  const unmountedRef = React.useRef(false);
  const autoStartRef = React.useRef(autoStart);
  autoStartRef.current = autoStart;

  const markSeen = React.useCallback(() => {
    if (markedRef.current) return;
    markedRef.current = true;
    try {
      window.localStorage.setItem(tourSeenKey(tourId), "1");
    } catch {
      // ignore unavailable storage
    }
    void markTourSeenAction(tourId);
  }, [tourId]);

  const finishQueue = React.useCallback(() => {
    try {
      const raw = window.localStorage.getItem(TOUR_QUEUE_KEY);
      if (!raw) return;
      const queue = parseTourQueue(raw);
      if (queue.length === 0) {
        window.localStorage.removeItem(TOUR_QUEUE_KEY);
        return;
      }
      const next = nextTourInQueue(queue, tourId);
      if (next) {
        window.location.assign(`${tourPathFor(next)}?tour=${next}`);
      } else {
        window.localStorage.removeItem(TOUR_QUEUE_KEY);
      }
    } catch {
      // ignore unavailable storage
    }
  }, [tourId]);

  const start = React.useCallback(
    (automatic: boolean) => {
      if (startedRef.current) return;
      startedRef.current = true;
      markedRef.current = false;
      markSeen();
      if (automatic) void markTourAutoStartedAction();

      const definition = TOUR_DEFINITIONS[tourId];
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const steps: DriveStep[] = definition.steps.map((step) => ({
        element: `[data-tour="${step.target}"]`,
        popover: {
          title: step.title,
          description: step.description,
          side: step.side,
          align: "center",
        },
      }));

      const config: Config = {
        steps,
        animate: !reducedMotion,
        smoothScroll: !reducedMotion,
        duration: reducedMotion ? 0 : 200,
        allowClose: true,
        allowKeyboardControl: true,
        overlayOpacity: 0.42,
        overlayColor: "#000000",
        stagePadding: 6,
        stageRadius: 8,
        popoverOffset: 12,
        skipMissingElement: true,
        showProgress: true,
        progressText: "{{current}} of {{total}}",
        nextBtnText: "Next",
        prevBtnText: "Back",
        doneBtnText: "Done",
        closeBtnLabel: "Close tour",
        popoverClass: "lifevels-tour-popover",
        focus: "popover",
        onPopoverRender: (popover, opts) => {
          const current = opts.state.activeIndex ?? opts.index ?? 0;
          const first = current <= 0;
          const last = current >= steps.length - 1;
          popover.previousButton.style.display = first ? "none" : "";
          popover.nextButton.textContent = last ? "Done" : "Next";
          popover.nextButton.setAttribute("aria-label", last ? "Done" : "Next");
          positionMobilePopover(popover, opts.driver);
        },
        onHighlighted: (element) => {
          if (!element) return;
          element.removeAttribute("aria-haspopup");
          element.removeAttribute("aria-expanded");
          element.removeAttribute("aria-controls");
        },
        onPopoverPositioned: (popover, opts) => {
          positionMobilePopover(popover, opts.driver);
        },
        onDestroyStarted: () => {
          markSeen();
          driverRef.current?.destroy();
        },
        onDestroyed: () => {
          driverRef.current = null;
          if (!unmountedRef.current) finishQueue();
        },
      };

      void import("driver.js").then(({ driver }) => {
        if (unmountedRef.current) return;
        const instance = driver(config);
        driverRef.current = instance;
        instance.drive();
      });
    },
    [finishQueue, markSeen, tourId],
  );

  React.useEffect(() => {
    unmountedRef.current = false;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("tour");
    const explicit = isTourId(requested) && requested === tourId;
    let onboardingInSession = false;
    try {
      onboardingInSession = window.sessionStorage.getItem(ONBOARDING_SESSION_KEY) === "1";
    } catch {
      // ignore unavailable storage
    }
    if (explicit) {
      start(false);
    } else if (autoStartRef.current && !onboardingInSession) {
      start(true);
    }

    const onStartRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ tourId?: string }>).detail;
      if (detail?.tourId === tourId) start(false);
    };
    window.addEventListener(START_TOUR_EVENT, onStartRequest);
    return () => {
      unmountedRef.current = true;
      window.removeEventListener(START_TOUR_EVENT, onStartRequest);
      if (driverRef.current) {
        driverRef.current.destroy();
        driverRef.current = null;
      }
      startedRef.current = false;
    };
  }, [start, tourId]);

  return null;
}
