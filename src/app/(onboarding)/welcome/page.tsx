import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, UnauthorizedError } from "@/server/db/context";
import {
  areas,
  finAccounts,
  finPockets,
  goals,
  trackers,
} from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import {
  getOnboardingState,
  getOnboardingSummary,
} from "@/server/services/onboarding";
import { getCurrentUser } from "@/server/system/current-user";
import { isDatabaseEmpty } from "@/lib/onboarding";
import {
  TRACKER_PRESETS,
  plannerYearFor,
} from "@/lib/onboarding-catalog";
import { todayISO } from "@/lib/dates";
import { SCREEN_TIME_TEMPLATE } from "@/server/services/trackers";
import { getHunterName } from "@/server/gamification/hunterSettings";
import { OnboardingWizard } from "@/components/onboarding/wizard/onboarding-wizard";

export const dynamic = "force-dynamic";

function firstNameFor(name: string | null | undefined, email: string): string {
  const fromName = name?.trim().split(/\s+/)[0];
  if (fromName) return fromName;
  const fromEmail = email.split("@")[0]?.split(/[._-]/)[0];
  return fromEmail ? fromEmail.charAt(0).toUpperCase() + fromEmail.slice(1) : "there";
}

export default async function WelcomePage() {
  let data: Awaited<ReturnType<typeof loadPage>>;
  try {
    data = await loadPage();
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/api/auth/session-expired");
    throw error;
  }
  return <OnboardingWizard {...data} />;
}

async function loadPage() {
  const db = await getDb();
  const user = await getCurrentUser();
  const [{ timezone }, state, summary, empty, hunterName] = await Promise.all([
    getAppSettings(),
    getOnboardingState(),
    getOnboardingSummary(),
    isDatabaseEmpty(),
    getHunterName(),
  ]);
  const today = todayISO(timezone);
  const year = plannerYearFor(today);
  const [areaRows, trackerRows, accountRows, pocketRows, goalRows] = await Promise.all([
    db.select().from(areas).orderBy(asc(areas.sortOrder), asc(areas.name)),
    db.select().from(trackers).orderBy(asc(trackers.sortOrder), asc(trackers.name)),
    db
      .select()
      .from(finAccounts)
      .where(eq(finAccounts.archived, false))
      .orderBy(asc(finAccounts.sortOrder), asc(finAccounts.name)),
    db.select().from(finPockets).orderBy(asc(finPockets.sortOrder), asc(finPockets.name)),
    db
      .select({ title: goals.title })
      .from(goals)
      .where(eq(goals.level, "year"))
      .orderBy(asc(goals.sortOrder)),
  ]);

  const trackerNames = trackerRows.map((row) => row.name);
  const screenTimeNames = new Set<string>(SCREEN_TIME_TEMPLATE.map((item) => item.name));
  const selectedPresets = TRACKER_PRESETS.filter((preset) =>
    trackerNames.includes(preset.name),
  ).map((preset) => preset.id);
  const initialAccounts = accountRows.map((account) => {
    const pocket = pocketRows.find(
      (row) => row.accountId === account.id && row.ownership === "others",
    );
    return {
      name: account.name,
      type: account.type,
      openingBalancePaise: account.openingBalancePaise,
      last4: account.last4 ?? "",
      usePocket: Boolean(pocket),
      pocketName: pocket?.name ?? "",
      pocketAmountPaise: pocket?.openingPaise ?? 0,
    };
  });
  const existingTitles = new Set(goalRows.map((row) => row.title));

  return {
    firstName: firstNameFor(user?.name, user?.email ?? "you@example.com"),
    avatarUrl: user?.image ?? null,
    email: user?.email ?? "",
    year,
    timezone,
    initialStep: state.resumeStep,
    summary,
    databaseEmpty: empty,
    hunterName,
    areas: areaRows.map((row) => ({ name: row.name, color: row.color })),
    initialPresets: selectedPresets,
    initialScreenTime: trackerNames.some((name) => screenTimeNames.has(name)),
    existingGoalTitles: [...existingTitles],
    initialAccounts,
    initialHunterEnabled: state.hunterEnabled,
  };
}
