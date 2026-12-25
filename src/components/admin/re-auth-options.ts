export type ReauthFlags = {
  hasPassword: boolean;
  ownerPasswordConfigured: boolean;
  googleSignInConfigured: boolean;
};

export type ReauthOptions = {
  passwordAvailable: boolean;
  ownerPasswordHint: boolean;
  googleAvailable: boolean;
};

/** Decides which confirmation options the shared admin re-auth dialog shows. */
export function resolveReauthOptions(flags: ReauthFlags): ReauthOptions {
  const passwordAvailable = flags.hasPassword || flags.ownerPasswordConfigured;
  return {
    passwordAvailable,
    ownerPasswordHint: !flags.hasPassword && flags.ownerPasswordConfigured,
    googleAvailable: flags.googleSignInConfigured,
  };
}

/** Google OAuth start URL that returns to this admin page after recent-auth confirms. */
export function reauthGoogleHref(pathname: string): string {
  return `/api/auth/google?next=${encodeURIComponent(pathname)}&reauth=1`;
}
