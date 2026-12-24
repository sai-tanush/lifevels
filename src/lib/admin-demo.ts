/**
 * Shared markers for the admin "demo data" set.
 *
 * Every demo account and row is tagged so removal is exact and cannot match a
 * real account or real metadata row. Demo emails use the reserved .invalid
 * domain, so they can never be a real Google or email account.
 */
export const ADMIN_DEMO_USER_PREFIX = "demo-";
export const ADMIN_DEMO_ROW_PREFIX = "demo-";
export const ADMIN_DEMO_EMAIL_DOMAIN = "demo.planvell.invalid";
export const ADMIN_DEMO_MEMBER_COUNT = 12;

export function isAdminDemoUserId(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(ADMIN_DEMO_USER_PREFIX);
}

export function isAdminDemoRowId(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(ADMIN_DEMO_ROW_PREFIX);
}

export function isAdminDemoEmail(value: unknown): boolean {
  return (
    typeof value === "string" && value.trim().toLowerCase().endsWith(`@${ADMIN_DEMO_EMAIL_DOMAIN}`)
  );
}
