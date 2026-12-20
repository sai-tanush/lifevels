import type { Metadata } from "next";
import { isAuthConfigured } from "@/lib/auth/password";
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
    <div className="w-full max-w-[320px]">
      <div className="mb-8 flex flex-col items-start gap-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-text font-mono text-[12px] font-semibold leading-none text-bg">
          27
        </span>
        <div>
          <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-text">
            Year Planner
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted">
            Private planner. Enter your password to continue.
          </p>
        </div>
      </div>

      <LoginForm next={next} disabled={!configured} />

      {!configured ? (
        <p className="mt-4 text-[12px] leading-relaxed text-danger">
          Set APP_PASSWORD or APP_PASSWORD_HASH in .env to enable sign in.
        </p>
      ) : null}
    </div>
  );
}
