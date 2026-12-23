/** Shared constants for the global agent kill switch stored in system_settings. */

export const AGENT_KILL_SWITCH_KEY = "agent_kill_switch";

export const AGENT_DISABLED_MESSAGE = "The assistant is turned off right now.";

export function parseKillSwitchValue(value: string | null | undefined): boolean {
  const raw = (value ?? "").trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on" || raw === "yes";
}
