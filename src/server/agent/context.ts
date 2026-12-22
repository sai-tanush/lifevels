import { formatInTimeZone } from "@/lib/dates";
import { AGENT_SCOPES as ALL_AGENT_SCOPES } from "@/lib/agent-scopes";
import type { ToolContext } from "./registry";
import { getAppSettings } from "@/server/settings";

/** Builds the per-request tool context (user's timezone, local today and granted scopes). */
export async function getToolContext(
  now: Date = new Date(),
  scopes: readonly string[] = ALL_AGENT_SCOPES,
): Promise<ToolContext> {
  const { timezone } = await getAppSettings();
  return { now, timezone, today: formatInTimeZone(now, timezone), scopes };
}
