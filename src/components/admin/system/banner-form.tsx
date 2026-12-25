"use client";

import * as React from "react";
import { updateBannerAction } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { ReauthMount } from "./reauth-mount";

export function BannerForm({ initial, reauth }: { initial: string; reauth: ReauthFlags }) {
  const [state, formAction, pending] = React.useActionState(updateBannerAction, undefined);
  const [text, setText] = React.useState(initial);
  const [reauthOpen, setReauthOpen] = React.useState(false);

  React.useEffect(() => {
    if (state?.needsReauth) setReauthOpen(true);
  }, [state]);

  React.useEffect(() => {
    setText(initial);
  }, [initial]);

  React.useEffect(() => {
    if (state?.ok) setText(state.banner ?? "");
  }, [state]);

  return (
    <>
      <form
        action={formAction}
        className="max-w-[640px] space-y-3"
        data-testid="system-banner-form"
      >
        <div className="space-y-1.5">
          <Label htmlFor="system-banner-input">Banner text</Label>
          <Input
            id="system-banner-input"
            name="text"
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="e.g. Maintenance tonight at 22:00 IST"
            autoComplete="off"
            disabled={pending}
          />
        </div>
        <p className="text-[12px] leading-snug text-text-muted">
          Plain text only (HTML is stripped), up to 200 characters. Shown at the top of every Life
          OS page. Leave empty to clear it.
        </p>
        {state?.error ? (
          <p role="alert" className="text-[13px] leading-snug text-danger">
            {state.error}
          </p>
        ) : null}
        {state?.ok && state.message ? (
          <p role="status" className="text-[13px] leading-snug text-success">
            {state.message}
          </p>
        ) : null}
        <Button type="submit" size="sm" disabled={pending} data-testid="system-banner-save">
          {pending ? "Saving…" : "Save banner"}
        </Button>
      </form>
      <ReauthMount open={reauthOpen} onOpenChange={setReauthOpen} reauth={reauth} />
    </>
  );
}
