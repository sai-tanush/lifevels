import { ONBOARDING_KEYS } from "@/lib/onboarding";
import { CHANGELOG_VERSION, latestChangelogItems, shouldShowWhatsNew } from "@/lib/changelog";
import { getSetting, setSetting } from "@/server/settings";
import { WhatsNewDialog } from "./whats-new-dialog";

/** Shows the changelog once per version to accounts that finished or skipped onboarding. */
export async function WhatsNewGate() {
  const [status, seenVersion] = await Promise.all([
    getSetting(ONBOARDING_KEYS.status),
    getSetting(ONBOARDING_KEYS.whatsnewSeenVersion),
  ]);
  if (!shouldShowWhatsNew({ seenVersion, onboardingStatus: status })) return null;
  // Mark it as shown before rendering so existing users see it exactly once.
  await setSetting(ONBOARDING_KEYS.whatsnewSeenVersion, CHANGELOG_VERSION);
  return <WhatsNewDialog version={CHANGELOG_VERSION} items={latestChangelogItems()} />;
}
