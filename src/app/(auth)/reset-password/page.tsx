import type { Metadata } from "next";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isEmailConfigured } from "@/server/email";
import { AuthCard } from "@/components/auth/auth-card";
import { TokenUrlCleanup } from "@/components/auth/token-url-cleanup";
import { ResetPasswordForm } from "./reset-password-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a new password",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.trim() : "";
  const emailConfigured = isEmailConfigured();

  if (!emailConfigured) {
    return (
      <AuthCard title="Choose a new password">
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

  if (!token) {
    return (
      <AuthCard title="Choose a new password">
        <div className="space-y-4 text-center">
          <p role="alert" className="text-[13px] leading-relaxed text-danger">
            {AUTH_MESSAGES.linkInvalid}
          </p>
          <p className="text-[12px] text-text-muted">
            <Link
              href="/forgot-password"
              className="text-accent-text underline-offset-2 hover:underline"
            >
              Request a new link
            </Link>
            {" · "}
            <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
              Back to sign in
            </Link>
          </p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description="This link works once. After saving, sign in again with your new password."
    >
      <TokenUrlCleanup />
      <ResetPasswordForm token={token} />
    </AuthCard>
  );
}
