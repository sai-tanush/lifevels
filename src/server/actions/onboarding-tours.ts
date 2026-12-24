"use server";

import { z } from "zod";
import { todayISO } from "@/lib/dates";
import { ONBOARDING_KEYS, TOUR_IDS } from "@/lib/onboarding";
import { CHANGELOG_VERSION } from "@/lib/changelog";
import { TOUR_AUTO_DAY_KEY, tourSeenKey } from "@/lib/tours";
import { getAppSettings, setSetting } from "@/server/settings";

const tourIdSchema = z.enum(TOUR_IDS);

export async function markTourSeenAction(tourId: string): Promise<{ ok: boolean }> {
  const parsed = tourIdSchema.safeParse(tourId);
  if (!parsed.success) return { ok: false };
  try {
    await setSetting(tourSeenKey(parsed.data), "1");
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function markTourAutoStartedAction(): Promise<{ ok: boolean }> {
  try {
    const { timezone } = await getAppSettings();
    await setSetting(TOUR_AUTO_DAY_KEY, todayISO(timezone));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

const versionSchema = z.string().trim().min(1).max(40);

export async function dismissWhatsNewAction(version: string): Promise<{ ok: boolean }> {
  const parsed = versionSchema.safeParse(version);
  if (!parsed.success) return { ok: false };
  if (parsed.data !== CHANGELOG_VERSION) return { ok: false };
  try {
    await setSetting(ONBOARDING_KEYS.whatsnewSeenVersion, parsed.data);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
