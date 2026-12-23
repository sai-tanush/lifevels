"use client";

import * as React from "react";
import Link from "next/link";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { PASSWORD_HINT, passwordPolicyError } from "@/lib/auth/password-policy";
import { signupAction } from "@/server/actions/auth-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordField } from "@/components/auth/password-field";
import { ResendVerificationForm } from "@/components/auth/resend-verification-form";

export function SignupForm() {
  const [state, formAction, pending] = React.useActionState(signupAction, undefined);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const livePolicyError = password ? passwordPolicyError(password, email) : null;
  const errorId = "signup-error";
  const hintId = "signup-password-hint";

  if (state?.ok) {
    return (
      <div className="space-y-4 text-center">
        <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
          Check your email
        </h2>
        <p className="text-pretty text-[13px] leading-relaxed text-text-muted">
          {AUTH_MESSAGES.signupSame}
        </p>
        <ResendVerificationForm email={email.trim()} idPrefix="signup-resend" />
        <p className="text-[12px] text-text-muted">
          <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="signup-name">Name</Label>
        <Input
          id="signup-name"
          name="name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="signup-email">Email</Label>
        <Input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          disabled={pending}
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? errorId : undefined}
        />
      </div>
      <PasswordField
        id="signup-password"
        name="password"
        label="Password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        required
        disabled={pending}
        invalid={Boolean(livePolicyError || state?.error)}
        describedBy={hintId + (state?.error ? ` ${errorId}` : "")}
      />
      <p
        id={hintId}
        aria-live="polite"
        className={
          livePolicyError
            ? "text-[12px] leading-snug text-danger"
            : "text-[12px] leading-snug text-text-muted"
        }
      >
        {livePolicyError ?? PASSWORD_HINT}
      </p>
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-[12px] text-text-muted">
        Already have an account?{" "}
        <Link href="/login" className="text-accent-text underline-offset-2 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
