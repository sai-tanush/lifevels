"use client";

import * as React from "react";
import {
  inviteEmailAction,
  removeAllowlistEmailAction,
  resetSignupPolicyAction,
  saveSignupPolicyAction,
} from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ReauthMount } from "./reauth-mount";

type Mode = "allowlist" | "open";

export type SignupPolicyPanelProps = {
  mode: Mode;
  maxUsers: number | null;
  allowedEmails: string[];
  source: "admin" | "env";
  overridden: { mode: boolean; maxUsers: boolean; allowedEmails: boolean };
  overridePresent: boolean;
  envDefaults: {
    mode: Mode;
    maxUsers: number | null;
    allowedEmails: string[];
  };
  hasPassword: boolean;
};

function RemoveAllowlistButton({
  email,
  hasPassword,
}: {
  email: string;
  hasPassword: boolean;
}) {
  const [state, formAction, pending] = React.useActionState(removeAllowlistEmailAction, undefined);
  const [reauthOpen, setReauthOpen] = React.useState(false);
  React.useEffect(() => {
    if (state?.needsReauth) setReauthOpen(true);
  }, [state]);

  return (
    <>
      <form action={formAction} className="flex items-center gap-2">
        <input type="hidden" name="email" value={email} />
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          disabled={pending}
          aria-label={`Remove ${email} from the allowlist`}
          data-testid="system-allowlist-remove"
        >
          {pending ? "Removing…" : "Remove"}
        </Button>
        {state?.error ? (
          <span role="alert" className="text-[11px] leading-snug text-danger">
            {state.error}
          </span>
        ) : null}
      </form>
      <ReauthMount open={reauthOpen} onOpenChange={setReauthOpen} hasPassword={hasPassword} />
    </>
  );
}

function ResetSignupPolicyButton({ hasPassword }: { hasPassword: boolean }) {
  const [state, formAction, pending] = React.useActionState(resetSignupPolicyAction, undefined);
  const [reauthOpen, setReauthOpen] = React.useState(false);
  React.useEffect(() => {
    if (state?.needsReauth) setReauthOpen(true);
  }, [state]);

  return (
    <>
      <form action={formAction} className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          disabled={pending}
          data-testid="system-signup-reset"
        >
          {pending ? "Resetting…" : "Use environment defaults"}
        </Button>
        {state?.error ? (
          <span role="alert" className="text-[11px] leading-snug text-danger">
            {state.error}
          </span>
        ) : null}
        {state?.ok && state.message ? (
          <span role="status" className="text-[11px] leading-snug text-text-muted">
            {state.message}
          </span>
        ) : null}
      </form>
      <ReauthMount open={reauthOpen} onOpenChange={setReauthOpen} hasPassword={hasPassword} />
    </>
  );
}

export function SignupPolicyPanel({
  mode: initialMode,
  maxUsers: initialMaxUsers,
  allowedEmails,
  source,
  overridden,
  overridePresent,
  envDefaults,
  hasPassword,
}: SignupPolicyPanelProps) {
  const [saveState, saveAction, savePending] = React.useActionState(
    saveSignupPolicyAction,
    undefined,
  );
  const [inviteState, inviteAction, invitePending] = React.useActionState(
    inviteEmailAction,
    undefined,
  );
  const [mode, setMode] = React.useState<Mode>(initialMode);
  const [maxText, setMaxText] = React.useState(
    initialMaxUsers === null ? "" : String(initialMaxUsers),
  );
  const [email, setEmail] = React.useState("");
  const [saveReauthOpen, setSaveReauthOpen] = React.useState(false);
  const [inviteReauthOpen, setInviteReauthOpen] = React.useState(false);

  React.useEffect(() => {
    setMode(initialMode);
    setMaxText(initialMaxUsers === null ? "" : String(initialMaxUsers));
  }, [initialMode, initialMaxUsers]);

  React.useEffect(() => {
    if (saveState?.needsReauth) setSaveReauthOpen(true);
  }, [saveState]);

  React.useEffect(() => {
    if (inviteState?.needsReauth) setInviteReauthOpen(true);
    if (inviteState?.ok) setEmail("");
  }, [inviteState]);

  const sourceNote =
    source === "admin"
      ? "An admin override is stored in system_settings and replaces the environment values."
      : "Using the environment defaults (SIGNUP_MODE, MAX_USERS, ALLOWED_EMAILS).";
  const envSummary = `Environment defaults: ${
    envDefaults.mode === "open" ? "open" : "allowlist"
  } · ${
    envDefaults.maxUsers === null ? "no account limit" : `max ${envDefaults.maxUsers} accounts`
  } · ${envDefaults.allowedEmails.length} allowlisted.`;

  return (
    <div className="space-y-6">
      <form action={saveAction} className="max-w-[720px] space-y-3" data-testid="system-signup-form">
        <div className="grid gap-3 @min-[620px]:grid-cols-[minmax(0,1fr)_200px]">
          <div className="space-y-1.5">
            <Label htmlFor="system-signup-mode">Sign-up mode</Label>
            <NativeSelect
              id="system-signup-mode"
              name="mode"
              value={mode}
              onChange={(event) => setMode(event.target.value === "open" ? "open" : "allowlist")}
              disabled={savePending}
            >
              <option value="allowlist">Allowlist only — invited or configured emails</option>
              <option value="open">Open — anyone can create an account</option>
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="system-signup-max">Maximum accounts</Label>
            <Input
              id="system-signup-max"
              name="maxUsers"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={maxText}
              onChange={(event) => setMaxText(event.target.value)}
              placeholder="No limit"
              disabled={savePending}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-snug text-text-muted">
          <span>{sourceNote}</span>
          <span>{envSummary}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={savePending} data-testid="system-signup-save">
            {savePending ? "Saving…" : "Save policy"}
          </Button>
        </div>
        {saveState?.error ? (
          <p role="alert" className="text-[13px] leading-snug text-danger">
            {saveState.error}
          </p>
        ) : null}
        {saveState?.ok && saveState.message ? (
          <p role="status" className="text-[13px] leading-snug text-success">
            {saveState.message}
          </p>
        ) : null}
      </form>
      {overridePresent ? (
        <div className="max-w-[720px]">
          <ResetSignupPolicyButton hasPassword={hasPassword} />
        </div>
      ) : null}

      <div className="max-w-[720px] space-y-3">
        <form
          action={inviteAction}
          className="grid gap-3 @min-[620px]:grid-cols-[minmax(0,1fr)_auto] @min-[620px]:items-end"
          data-testid="system-invite-form"
        >
          <div className="space-y-1.5">
            <Label htmlFor="system-invite-email">Invite email</Label>
            <Input
              id="system-invite-email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="friend@example.com"
              autoComplete="off"
              required
              disabled={invitePending}
            />
          </div>
          <Button type="submit" variant="outline" size="sm" disabled={invitePending} data-testid="system-invite-submit">
            {invitePending ? "Adding…" : "Invite"}
          </Button>
        </form>
        <p className="text-[12px] leading-snug text-text-muted">
          Invite adds the address to the DB-backed allowlist. Allowlist mode uses it to decide who
          can sign up.
        </p>
        {inviteState?.error ? (
          <p role="alert" className="text-[13px] leading-snug text-danger">
            {inviteState.error}
          </p>
        ) : null}
        {inviteState?.ok && inviteState.message ? (
          <p role="status" className="text-[13px] leading-snug text-success">
            {inviteState.message}
          </p>
        ) : null}
      </div>

      <div className="max-w-[720px] space-y-2" data-testid="system-allowlist">
        <p className="text-[12px] font-medium text-text-muted">
          Allowlist · {allowedEmails.length}{" "}
          {overridden.allowedEmails ? "(admin override)" : "(environment default)"}
        </p>
        {allowedEmails.length === 0 ? (
          <p className="text-[13px] text-text-muted">No emails on the allowlist.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {allowedEmails.map((allowed) => (
              <li
                key={allowed}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[13px]"
              >
                <span className="min-w-0 break-all text-text">{allowed}</span>
                <RemoveAllowlistButton email={allowed} hasPassword={hasPassword} />
              </li>
            ))}
          </ul>
        )}
        {mode === "open" ? (
          <p className="text-[12px] leading-snug text-text-muted">
            Open mode lets any email sign up; the allowlist is only used when sign-up mode is
            allowlist.
          </p>
        ) : null}
      </div>

      <ReauthMount
        open={saveReauthOpen}
        onOpenChange={setSaveReauthOpen}
        hasPassword={hasPassword}
      />
      <ReauthMount
        open={inviteReauthOpen}
        onOpenChange={setInviteReauthOpen}
        hasPassword={hasPassword}
      />
    </div>
  );
}
