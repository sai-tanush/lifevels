"use server";

import { assertSuperAdminAction } from "@/server/admin/guard";
import { getActivityFeed, type ActivityFeedPage } from "./feed";

export type LoadActivityFeedInput = {
  userId?: string | null;
  area?: string | null;
  action?: string | null;
  cursor?: string | null;
  limit?: number;
};

export async function loadActivityFeedAction(
  input: LoadActivityFeedInput = {},
): Promise<ActivityFeedPage> {
  try {
    await assertSuperAdminAction();
  } catch {
    throw new Error("Not found.");
  }
  return getActivityFeed({
    userId: typeof input.userId === "string" ? input.userId : null,
    area: typeof input.area === "string" ? input.area : null,
    action: typeof input.action === "string" ? input.action : null,
    cursor: typeof input.cursor === "string" ? input.cursor : null,
    limit: typeof input.limit === "number" ? input.limit : undefined,
  });
}
