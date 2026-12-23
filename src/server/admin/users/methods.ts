export type SignInMethods = "google" | "password" | "both";

/**
 * Infers sign-in methods from stored metadata only. Accounts with a password
 * credential use passwords; Google is indicated by the Google profile image
 * (the schema has no separate provider column). Accounts without a password
 * can only have come from Google sign-in.
 */
export function inferSignInMethods(hasPassword: boolean, image: string | null): SignInMethods {
  if (hasPassword && image) return "both";
  if (hasPassword) return "password";
  return "google";
}

export const SIGN_IN_METHOD_LABELS: Record<SignInMethods, string> = {
  google: "Google",
  password: "Password",
  both: "Google + password",
};
