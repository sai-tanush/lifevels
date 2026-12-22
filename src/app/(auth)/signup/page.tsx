import type { Metadata } from "next";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isEmailConfigured } from "@/server/email";
import { AuthCard } from "@/components/auth/auth-card";
import { SignupForm } from "./signup-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create account",
};

export default function SignupPage() {
  const emailConfigured = isEmailConfigured();
  return (
    <AuthCard
      title="Create your account"
      description="Confirm your email, then sign in with your password."
      footer="Private by default. Your data stays yours."
    >
      {emailConfigured ? (
        <SignupForm />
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
