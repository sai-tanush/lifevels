import { todayISO } from "@/lib/dates";
import { ONBOARDING_KEYS, shouldShowWelcome } from "@/lib/onboarding";
import { TOUR_AUTO_DAY_KEY, canAutoStartTour, tourSeenKey, type TourId } from "@/lib/tours";
import { getAppSettings, getSetting } from "@/server/settings";
import { Tour } from "./tour";

/** Server wrapper: decides whether a page's tour should auto-start on this visit. */
export async function PageTour({ tourId }: { tourId: TourId }) {
  const [status, seenRaw, lastAutoDay, { timezone }] = await Promise.all([
    getSetting(ONBOARDING_KEYS.status),
    getSetting(tourSeenKey(tourId)),
    getSetting(TOUR_AUTO_DAY_KEY),
    getAppSettings(),
  ]);
  const seen = seenRaw === "1";
  let autoStart = false;
  if (!seen && (status === "completed" || status === "skipped")) {
    const wizardActive = await shouldShowWelcome();
    autoStart = canAutoStartTour({
      seen,
      status,
      shouldShowWelcome: wizardActive,
      lastAutoDay,
      today: todayISO(timezone),
    });
  }
  return <Tour tourId={tourId} autoStart={autoStart} />;
}
