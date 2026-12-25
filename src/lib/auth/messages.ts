import { PASSWORD_HINT } from "./password-policy";

export const AUTH_MESSAGES = {
  invalidCredentials: "Email or password is wrong.",
  accountDisabled: "This account is disabled. Contact the person who runs this Lifevels.",
  accountDeletionDue: "This account is scheduled for deletion and can no longer be recovered.",
  unverifiedEmail: "Confirm your email first.",
  rateLimited: "Too many tries. Wait a few minutes and try again.",
  emailNotConfigured: "Email isn't set up on this server.",
  signupSame: "If that address can sign up, we've sent a link.",
  resendSame: "If that address needs confirming, we've sent a link.",
  forgotSame: "If that address has an account, we've sent a reset link.",
  linkInvalid: "That link is invalid or has expired. Request a new one.",
  emailRequired: "Enter your email address.",
  emailInvalid: "Enter a valid email address.",
  passwordRequired: "Enter a password.",
  passwordMismatch: "Passwords don't match.",
  currentPasswordWrong: "Current password is wrong.",
  passwordHint: PASSWORD_HINT,
} as const;
