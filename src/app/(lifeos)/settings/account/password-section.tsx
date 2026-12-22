"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { PASSWORD_HINT, passwordPolicyError } from "@/lib/auth/password-policy";
import {
  changePasswordAction,
  setPasswordAction,
  signOutEverywhereAction,
} from "@/server/actions/account-auth";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/auth/password-field";

function ChangePasswordForm() {
  const router = useRouter();
  const [state, formAction, pending] = React.useActionState(changePasswordAction, undefined);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const livePolicyError = newPassword ? passwordPolicyError(newPassword) : null;
  const errorId = "change-password-error";
  const hintId = "change-password-hint";

  React.useEffect(() => {
    if (!state?.ok) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    router.refresh();
  }, [state?.ok, router]);

  return (
    <form action={formAction} className="max-w-[640px] space-y-4">
      <PasswordField
        id="current-password"
        name="currentPassword"
        label="Current password"
        autoComplete="current-password"
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
        required
        disabled={pending}
        invalid={Boolean(state?.error)}
        describedBy={state?.error ? errorId : undefined}
      />
      <PasswordField
        id="new-password"
        name="newPassword"
        label="New password"
        autoComplete="new-password"
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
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
      <PasswordField
        id="confirm-new-password"
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        required
        disabled={pending}
        invalid={Boolean(state?.error)}
        describedBy={state?.error ? errorId : undefined}
      />
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-[13px] leading-snug text-success">
          Password changed. Other devices were signed out.
        </p>
      ) : null}
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}

function SetPasswordForm() {
  const router = useRouter();
  const [state, formAction, pending] = React.useActionState(setPasswordAction, undefined);
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const livePolicyError = newPassword ? passwordPolicyError(newPassword) : null;
  const errorId = "set-password-error";
  const hintId = "set-password-hint";

  React.useEffect(() => {
    if (!state?.ok) return;
    setNewPassword("");
    setConfirmPassword("");
    router.refresh();
  }, [state?.ok, router]);

  return (
    <form action={formAction} className="max-w-[640px] space-y-4">
      <p className="text-[13px] leading-relaxed text-text-muted">
        Your account signs in with Google. Set a password to sign in with email too.
      </p>
      <PasswordField
        id="new-password"
        name="newPassword"
        label="New password"
        autoComplete="new-password"
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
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
      <PasswordField
        id="confirm-new-password"
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        required
        disabled={pending}
        invalid={Boolean(state?.error)}
        describedBy={state?.error ? errorId : undefined}
      />
      {state?.error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-snug text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-[13px] leading-snug text-success">
          Password set.
        </p>
      ) : null}
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Set password"}
      </Button>
    </form>
  );
}

function SignOutEverywhereForm() {
  const [state, formAction, pending] = React.useActionState(signOutEverywhereAction, undefined);
  return (
    <form action={formAction} className="mt-6 max-w-[640px] space-y-2 border-t border-border pt-5">
      <p className="text-[12px] leading-relaxed text-text-muted">
        Sign out on every other device. This device stays signed in.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Signing out…" : "Sign out everywhere"}
        </Button>
        {state?.ok ? (
          <p role="status" className="text-[12px] leading-snug text-success">
            Signed out on all other devices.
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function PasswordSection({ hasPassword }: { hasPassword: boolean }) {
  return (
    <div>
      {hasPassword ? <ChangePasswordForm /> : <SetPasswordForm />}
      <SignOutEverywhereForm />
    </div>
  );
}
