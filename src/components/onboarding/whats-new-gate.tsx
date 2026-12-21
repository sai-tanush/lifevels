import { ONBOARDING_KEYS, shouldShowWelcome } from "@/lib/onboarding";
import { CHANGELOG_VERSION, latestChangelogItems, shouldShowWhatsNew } from "@/lib/changelog";
import { getSetting } from "@/server/settings";
import { WhatsNewDialog } from "./whats-new-dialog";

/** Shows the changelog once per version after sign-in, never during the wizard. */
export async function WhatsNewGate() {
  const status = await getSetting(ONBOARDING_KEYS.status);
  // Legacy planners without an onboarding status are never interrupted.
  if (!status) return null;
  const [seenVersion, wizardActive] = await Promise.all([
    getSetting(ONBOARDING_KEYS.whatsNewSeenVersion),
    shouldShowWelcome(),
  ]);
  if (!shouldShowWhatsNew({ seenVersion, wizardActive })) return null;
  return <WhatsNewDialog version={CHANGELOG_VERSION} items={latestChangelogItems()} />;
}
