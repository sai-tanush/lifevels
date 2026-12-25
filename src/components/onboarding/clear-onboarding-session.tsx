"use client";

import * as React from "react";
import { clearOnboardingSession } from "@/lib/tours";

/** Clears a stale per-tab onboarding marker whenever signed-out pages load. */
export function ClearOnboardingSession() {
  React.useEffect(() => {
    clearOnboardingSession();
  }, []);
  return null;
}
