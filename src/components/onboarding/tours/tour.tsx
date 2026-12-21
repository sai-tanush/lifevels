"use client";

import * as React from "react";
import type { Config, DriveStep, Driver, PopoverDOM } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";
import {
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
import { markTourSeenAction } from "@/server/actions/onboarding-tours";

function positionMobilePopover(popover: PopoverDOM, driverInstance: Driver) {
  if (typeof window === "undefined" || window.innerWidth >= 640) return;
  const element = driverInstance.getActiveElement();
  const wrapper = popover.wrapper;
  if (!element || element.id === "driver-dummy-element") {
    wrapper.classList.remove("planvell-tour-top");
    return;
  }
  const rect = element.getBoundingClientRect();
  const cardSpace = 210;
  const nearBottom = rect.bottom > window.innerHeight - cardSpace;
  wrapper.classList.toggle("planvell-tour-top", nearBottom);
}

function removeTourQueryParam() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("tour")) return;
    url.searchParams.delete("tour");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next || url.pathname);
  } catch {
    // ignore history failures
  }
}

export function Tour({ tourId, autoStart }: { tourId: TourId; autoStart: boolean }) {
  const driverRef = React.useRef<Driver | null>(null);
  const markedRef = React.useRef(false);
  const startedRef = React.useRef(false);
  const unmountedRef = React.useRef(false);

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

  const start = React.useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    markedRef.current = false;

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
      popoverClass: "planvell-tour-popover",
      focus: "popover",
      onPopoverRender: (popover, opts) => {
        positionMobilePopover(popover, opts.driver);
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
  }, [finishQueue, markSeen, tourId]);

  React.useEffect(() => {
    unmountedRef.current = false;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("tour");
    const explicit = isTourId(requested) && requested === tourId;
    if (explicit) {
      removeTourQueryParam();
      start();
    } else if (autoStart) {
      start();
    }

    const onStartRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ tourId?: string }>).detail;
      if (detail?.tourId === tourId) start();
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
  }, [autoStart, start, tourId]);

  return null;
}
