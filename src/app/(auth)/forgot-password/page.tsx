import type { Metadata } from "next";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isEmailConfigured } from "@/server/email";
import { AuthCard } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "./forgot-password-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot password",
};

export default function ForgotPasswordPage() {
  const emailConfigured = isEmailConfigured();
  return (
    <AuthCard
      title="Forgot password"
      description="We'll email you a one-time link to choose a new password."
    >
      {emailConfigured ? (
        <ForgotPasswordForm />
      ) : (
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
      )}
    </AuthCard>
  );
}
