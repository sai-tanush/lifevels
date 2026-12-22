import { formatInTimeZone } from "@/lib/dates";
import type { ToolContext } from "./registry";
import { getAppSettings } from "@/server/settings";

/** Builds the per-request tool context (user's timezone and local today). */
export async function getToolContext(now: Date = new Date()): Promise<ToolContext> {
  const { timezone } = await getAppSettings();
  return { now, timezone, today: formatInTimeZone(now, timezone) };
}
