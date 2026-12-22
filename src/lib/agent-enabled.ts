/** AGENT_ENABLED defaults to true; "false" (or 0/off/no) hides the agent API and settings. */
export function isAgentEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.AGENT_ENABLED?.trim().toLowerCase();
  if (!raw) return true;
  return !["false", "0", "off", "no"].includes(raw);
}
