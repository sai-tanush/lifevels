"use server";

import { z } from "zod";
import { assertSuperAdminAction } from "@/server/admin/guard";
import { getActivityFeed, type ActivityFeedPage } from "./feed";

export type LoadActivityFeedInput = {
  userId?: string | null;
  area?: string | null;
  action?: string | null;
  cursor?: string | null;
  limit?: number;
};

const feedInputSchema = z.object({
  userId: z.string().trim().max(200).nullish(),
  area: z.string().trim().max(60).nullish(),
  action: z.string().trim().max(120).nullish(),
  cursor: z.string().trim().max(300).nullish(),
  limit: z.number().int().min(1).max(100).nullish(),
});

export async function loadActivityFeedAction(
  input: LoadActivityFeedInput = {},
): Promise<ActivityFeedPage> {
  try {
    await assertSuperAdminAction();
  } catch {
    throw new Error("Not found.");
  }
  const parsed = feedInputSchema.safeParse(input ?? {});
  if (!parsed.success) throw new Error("Check the activity filters.");
  return getActivityFeed({
    userId: parsed.data.userId ?? null,
    area: parsed.data.area ?? null,
    action: parsed.data.action ?? null,
    cursor: parsed.data.cursor ?? null,
    limit: parsed.data.limit ?? undefined,
  });
}
