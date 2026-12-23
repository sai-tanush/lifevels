import { eq } from "drizzle-orm";
import {
  AGENT_DISABLED_MESSAGE,
  AGENT_KILL_SWITCH_KEY,
  parseKillSwitchValue,
} from "@/lib/agent-kill-switch";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";

export { AGENT_DISABLED_MESSAGE, AGENT_KILL_SWITCH_KEY };

/** Reads the global assistant kill switch from system_settings. */
export function getAgentKillSwitch(): boolean {
  try {
    const row = systemDb
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, AGENT_KILL_SWITCH_KEY))
      .get();
    return parseKillSwitchValue(row?.value);
  } catch {
    return false;
  }
}

/** Writes the global agent kill switch. Only the guarded admin action calls this. */
export function setAgentKillSwitch(enabled: boolean, now: Date = new Date()): boolean {
  const value = enabled ? "true" : "false";
  systemDb
    .insert(systemSettings)
    .values({ key: AGENT_KILL_SWITCH_KEY, value, updatedAt: now })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value, updatedAt: now },
    })
    .run();
  return enabled;
}
