import type { Metadata } from "next";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isEmailConfigured } from "@/server/email";
import { AuthCard } from "@/components/auth/auth-card";
import { ResendVerificationForm } from "@/components/auth/resend-verification-form";
import { TokenUrlCleanup } from "@/components/auth/token-url-cleanup";
import { VerifyEmailForm } from "./verify-email-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirm email",
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.trim() : "";
  const emailConfigured = isEmailConfigured();

  if (!emailConfigured) {
    return (
      <AuthCard title="Confirm your email">
        <div className="space-y-4 text-center">
          <p role="status" className="text-[13px] leading-relaxed text-text-muted">
            {AUTH_MESSAGES.emailNotConfigured}
          </p>
          <Link
            href="/login"
            className="text-[13px] font-medium text-accent-text underline-offset-2 hover:underline"
          >
            Back to sign in
          </Link>
        </div>
      </AuthCard>
    );
  }

  if (token) {
    return (
      <AuthCard
        title="Confirm your email"
        description="Click the button to confirm this address for your Lifevels account."
      >
        <TokenUrlCleanup />
        <VerifyEmailForm token={token} />
        <p className="text-center text-[12px] text-text-muted">
          <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
            Back to sign in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Confirm your email"
      description="Enter your email and we'll send a new confirmation link."
    >
      <ResendVerificationForm submitLabel="Send a new link" idPrefix="verify-resend" />
      <p className="text-center text-[12px] text-text-muted">
        <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}
