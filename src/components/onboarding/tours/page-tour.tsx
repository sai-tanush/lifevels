import { ONBOARDING_KEYS, shouldShowWelcome } from "@/lib/onboarding";
import { canAutoStartTour, tourSeenKey, type TourId } from "@/lib/tours";
import { getSetting } from "@/server/settings";
import { Tour } from "./tour";

/** Server wrapper: decides whether a page's tour should auto-start on this visit. */
export async function PageTour({ tourId }: { tourId: TourId }) {
  const [status, seenRaw] = await Promise.all([
    getSetting(ONBOARDING_KEYS.status),
    getSetting(tourSeenKey(tourId)),
  ]);
  const seen = seenRaw === "1";
  let autoStart = false;
  if (!seen && (status === "completed" || status === "skipped")) {
    const wizardActive = await shouldShowWelcome();
    autoStart = canAutoStartTour({ seen, status, shouldShowWelcome: wizardActive });
  }
  return <Tour tourId={tourId} autoStart={autoStart} />;
}
