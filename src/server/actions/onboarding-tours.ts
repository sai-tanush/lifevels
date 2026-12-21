"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ONBOARDING_KEYS, TOUR_IDS } from "@/lib/onboarding";
import { CHANGELOG_VERSION } from "@/lib/changelog";
import { tourSeenKey } from "@/lib/tours";
import { setSetting } from "@/server/settings";

const tourIdSchema = z.enum(TOUR_IDS);

export async function markTourSeenAction(tourId: string): Promise<{ ok: boolean }> {
  const parsed = tourIdSchema.safeParse(tourId);
  if (!parsed.success) return { ok: false };
  try {
    await setSetting(tourSeenKey(parsed.data), "1");
    revalidatePath("/settings/preferences");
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
    await setSetting(ONBOARDING_KEYS.whatsNewSeenVersion, parsed.data);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
