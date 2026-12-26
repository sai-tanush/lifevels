import { getEffectiveSignupPolicy } from "@/server/admin/system/signup-policy";

export type PublicSignupMode = "open" | "allowlist";

/**
 * The effective public sign-up mode: the admin override in system_settings
 * when set, otherwise SIGNUP_MODE from the environment. Safe for public pages
 * because it reads only the mode, never the allowlist or limit.
 */
export async function getPublicSignupMode(): Promise<PublicSignupMode> {
  return getEffectiveSignupPolicy().mode;
}
