import type { Metadata } from "next";
import { isAuthConfigured } from "@/lib/auth/password";
import { BrandMark } from "@/components/lifeos/brand";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "";
  const configured = isAuthConfigured();

  return (
    <div className="w-full max-w-[336px] rounded-lg border border-border bg-bg p-6">
      <div className="flex flex-col items-center text-center">
        <BrandMark className="h-8 w-8 text-[12px]" />
        <h1 className="mt-4 text-[20px] font-semibold leading-tight tracking-[-0.02em] text-text">
          Planvel
        </h1>
        <p className="mt-1 text-pretty text-[13px] leading-relaxed text-text-muted">
          Enter your password to continue.
        </p>
      </div>

      <div className="mt-6">
        <LoginForm next={next} disabled={!configured} />
      </div>

      {!configured ? (
        <p className="mt-4 text-[12px] leading-relaxed text-danger">
          Set APP_PASSWORD or APP_PASSWORD_HASH in .env to enable sign in.
        </p>
      ) : null}

      <p className="mt-6 text-center text-[11px] text-text-muted">Private planner</p>
    </div>
  );
}
