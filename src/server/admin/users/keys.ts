/** Keys in the shared system_settings table for admin per-user agent controls. */
export function userAgentAutoApplyOffKey(userId: string): string {
  return `user:${userId}:agent_auto_apply_off`;
}

export function userAgentDailyCapKey(userId: string): string {
  return `user:${userId}:agent_daily_cap`;
}
