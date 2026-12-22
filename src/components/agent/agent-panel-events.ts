export const OPEN_AGENT_EVENT = "planner:open-agent";

export function openAgentPanel(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_AGENT_EVENT));
  }
}
