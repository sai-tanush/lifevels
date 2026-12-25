import { isAuthConfigured } from "@/lib/auth/password";
import { isGoogleSignInConfigured } from "@/lib/auth/google-signin";
import { hasPasswordCredential } from "@/server/system/credentials";
import type { ReauthFlags } from "@/components/admin/re-auth-options";

/** Confirmation methods available to the signed-in owner for destructive admin actions. */
export function getAdminReauthFlags(userId: string): ReauthFlags {
  return {
    hasPassword: hasPasswordCredential(userId),
    ownerPasswordConfigured: isAuthConfigured(),
    googleSignInConfigured: isGoogleSignInConfigured(),
  };
}
