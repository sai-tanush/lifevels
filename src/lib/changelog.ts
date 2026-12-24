export type ChangelogEntry = {
  version: string;
  title?: string;
  items: string[];
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "2026.12",
    title: "What's new in Lifevels",
    items: [
      "Accounts and investments: see where your money is, track balances and watch net worth.",
      "Multi-user sign-in: everyone gets their own Lifevels with a private database.",
      "Strava: sync workouts automatically into the Hunter System.",
      "Import mutual fund CAS statements and bank statement PDFs.",
      "Screen time: track daily limits for YouTube, Instagram and Shorts & Reels.",
    ],
  },
];

export const CHANGELOG_VERSION = CHANGELOG[0].version;

export const LATEST_CHANGELOG = CHANGELOG[0];

export function shouldShowWhatsNew(input: {
  seenVersion: string | null | undefined;
  onboardingStatus: string | null | undefined;
  wizardActive?: boolean;
}): boolean {
  if (input.wizardActive) return false;
  if (input.onboardingStatus === "pending" || input.onboardingStatus === "in_progress") {
    return false;
  }
  return input.seenVersion !== CHANGELOG_VERSION;
}

export function latestChangelogItems(): string[] {
  return LATEST_CHANGELOG.items;
}
