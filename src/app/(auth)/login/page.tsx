import type { Metadata } from "next";
import { isAuthConfigured } from "@/lib/auth/password";
import {
  isGoogleSignInConfigured,
  safeNextPath,
  signInErrorMessage,
} from "@/lib/auth/google-signin";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isEmailConfigured } from "@/server/email";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "./login-form";
import { OwnerPasswordSection } from "./owner-password-section";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in",
};

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-[18px] w-[18px]">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[];
    error?: string | string[];
    deleted?: string | string[];
    deletion?: string | string[];
    verified?: string | string[];
    reset?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "";
  const error = signInErrorMessage(typeof params.error === "string" ? params.error : null);
  const deleted = typeof params.deleted === "string" && params.deleted === "1";
  const deletionScheduled = typeof params.deletion === "string" && params.deletion === "scheduled";
  const verified = typeof params.verified === "string" && params.verified === "1";
  const reset = typeof params.reset === "string" && params.reset === "1";
  const google = isGoogleSignInConfigured();
  const ownerPassword = isAuthConfigured();
  const emailConfigured = isEmailConfigured();
  const googleHref = `/api/auth/google?next=${encodeURIComponent(safeNextPath(next))}`;

  return (
    <AuthCard
      title="Welcome to Lifevels"
      description="Your 2027: goals, habits, money and training in one place."
      footer="Private by default. Your data stays yours."
    >
      {error ? (
        <p role="alert" className="text-center text-[13px] leading-snug text-danger">
          {error}
        </p>
      ) : null}
      {deletionScheduled ? (
        <p role="status" data-testid="login-deletion-scheduled" className="text-center text-[13px] leading-snug text-text">
          Your account is scheduled for deletion in 24 hours. Sign in before then to cancel.
        </p>
      ) : null}
      {deleted ? (
        <p role="status" className="text-center text-[13px] leading-snug text-success">
          Your account was deleted.
        </p>
      ) : null}
      {verified ? (
        <p role="status" className="text-center text-[13px] leading-snug text-success">
          Your email is confirmed. Sign in to continue.
        </p>
      ) : null}
      {reset ? (
        <p role="status" className="text-center text-[13px] leading-snug text-success">
          Your password was reset. Sign in with your new password.
        </p>
      ) : null}

      {google ? (
        <a
          href={googleHref}
          className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-md border border-border bg-bg px-4 text-[14px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <GoogleLogo />
          Continue with Google
        </a>
      ) : null}

      {google ? (
        <div className="flex items-center gap-3 text-[12px] text-text-muted" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          or continue with email
          <span className="h-px flex-1 bg-border" />
        </div>
      ) : null}

      <LoginForm next={next} autoFocus={!google} showLinks={emailConfigured} />

      {!emailConfigured ? (
        <p className="text-center text-[12px] leading-snug text-text-muted">
          {AUTH_MESSAGES.emailNotConfigured}
        </p>
      ) : null}

      {ownerPassword ? <OwnerPasswordSection next={next} /> : null}

      {!google && !ownerPassword && !emailConfigured ? (
        <div className="rounded-md bg-bg-subtle px-3 py-3 text-[13px] leading-relaxed text-text-muted">
          <p className="font-medium text-text">Sign-in isn&rsquo;t set up yet.</p>
          <p className="mt-1">
            Add <code className="font-mono text-[12px]">GOOGLE_CLIENT_ID</code>,{" "}
            <code className="font-mono text-[12px]">GOOGLE_CLIENT_SECRET</code> and{" "}
            <code className="font-mono text-[12px]">ALLOWED_EMAILS</code> (or{" "}
            <code className="font-mono text-[12px]">APP_PASSWORD</code>) to{" "}
            <code className="font-mono text-[12px]">.env</code>, then restart.
          </p>
        </div>
      ) : null}
    </AuthCard>
  );
}
