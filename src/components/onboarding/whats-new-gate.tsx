import { ONBOARDING_KEYS, shouldShowWelcome } from "@/lib/onboarding";
import { CHANGELOG_VERSION, latestChangelogItems, shouldShowWhatsNew } from "@/lib/changelog";
import { getSetting, setSetting } from "@/server/settings";
import { WhatsNewDialog } from "./whats-new-dialog";

/** Shows the changelog once per version after sign-in, never during the wizard. */
export async function WhatsNewGate() {
  const status = await getSetting(ONBOARDING_KEYS.status);
  // Users who skipped setup are not interrupted; completed/sample flows store the version.
  if (status === "skipped") return null;
  const [seenVersion, wizardActive] = await Promise.all([
    getSetting(ONBOARDING_KEYS.whatsnewSeenVersion),
    shouldShowWelcome(),
  ]);
  if (!shouldShowWhatsNew({ seenVersion, wizardActive })) return null;
  // Mark it as shown before rendering so existing users see it exactly once.
  await setSetting(ONBOARDING_KEYS.whatsnewSeenVersion, CHANGELOG_VERSION);
  return <WhatsNewDialog version={CHANGELOG_VERSION} items={latestChangelogItems()} />;
}
