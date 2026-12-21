"use client";

import * as React from "react";
import { Map, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  TOUR_DEFINITIONS,
  TOUR_IDS,
  TOUR_QUEUE_KEY,
  tourPathFor,
  type TourId,
} from "@/lib/tours";
import { ONBOARDING_DISMISS_KEY } from "@/components/planning/onboarding-checklist";

function replayTour(id: TourId) {
  try {
    window.localStorage.removeItem(TOUR_QUEUE_KEY);
  } catch {
    // ignore unavailable storage
  }
  window.location.assign(`${tourPathFor(id)}?tour=${id}`);
}

function replayAllTours() {
  try {
    window.localStorage.setItem(TOUR_QUEUE_KEY, JSON.stringify([...TOUR_IDS]));
  } catch {
    // ignore unavailable storage
  }
  window.location.assign(`${tourPathFor("dashboard")}?tour=dashboard`);
}

export function TourSettings() {
  return (
    <div className="space-y-6">
      <ul className="divide-y divide-border border-y border-border">
        {TOUR_IDS.map((id) => {
          const tour = TOUR_DEFINITIONS[id];
          return (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5"
            >
              <div className="min-w-0 flex-1 basis-[200px]">
                <p className="text-[14px] font-medium text-text">{tour.label}</p>
                <p className="mt-0.5 text-[12px] text-text-muted">{tour.description}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => replayTour(id)}
                className="h-11 md:h-8"
                aria-label={`Replay ${tour.label} tour`}
              >
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Replay
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={replayAllTours} className="h-11 md:h-8">
          <Map className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Replay all
        </Button>
        <button
          type="button"
          onClick={() => {
            try {
              window.localStorage.removeItem(ONBOARDING_DISMISS_KEY);
            } catch {
              // ignore unavailable storage
            }
            window.location.assign("/dashboard");
          }}
          className="inline-flex h-11 items-center rounded-md px-2 text-[13px] font-medium text-accent-text transition-colors duration-150 ease-out hover:bg-bg-subtle md:h-8"
        >
          Show setup checklist
        </button>
      </div>
    </div>
  );
}
