"use client";

import * as React from "react";
import { clearRateLimitAction } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ReauthFlags } from "@/components/admin/re-auth-options";
import { ReauthMount } from "./reauth-mount";

export function RateLimitForm({ reauth }: { reauth: ReauthFlags }) {
  const [state, formAction, pending] = React.useActionState(clearRateLimitAction, undefined);
  const [scope, setScope] = React.useState("ip");
  const [value, setValue] = React.useState("");
  const [reauthOpen, setReauthOpen] = React.useState(false);

  React.useEffect(() => {
    if (state?.needsReauth) setReauthOpen(true);
  }, [state]);

  return (
    <>
      <form
        action={formAction}
        className="grid max-w-[720px] gap-3 @min-[620px]:grid-cols-[170px_minmax(0,1fr)_auto] @min-[620px]:items-end"
        data-testid="system-ratelimit-form"
      >
        <div className="space-y-1.5">
          <Label htmlFor="system-ratelimit-scope">Match by</Label>
          <NativeSelect
            id="system-ratelimit-scope"
            name="scope"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            disabled={pending}
          >
            <option value="ip">IP address or prefix</option>
            <option value="email">Email address</option>
            <option value="all">All keys</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="system-ratelimit-value">Value</Label>
          <Input
            id="system-ratelimit-value"
            name="value"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={
              scope === "email" ? "jane@example.com" : scope === "all" ? "Not needed" : "203.0.113.42 or 203.0.113.0/24"
            }
            disabled={pending || scope === "all"}
            autoComplete="off"
          />
        </div>
        <Button type="submit" size="sm" disabled={pending} data-testid="system-ratelimit-submit">
          {pending ? "Clearing…" : "Clear limits"}
        </Button>
        <div className="min-w-0 text-[12px] leading-snug @min-[620px]:col-span-3">
          {state?.error ? (
            <p role="alert" className="text-danger">
              {state.error}
            </p>
          ) : null}
          {state?.ok && state.message ? (
            <p role="status" className="text-success">
              {state.message}
            </p>
          ) : null}
          {!state ? (
            <p className="text-text-muted">
              Clears fixed-window counters in auth_attempts for the chosen IP prefix, email, or
              every key.
            </p>
          ) : null}
        </div>
      </form>
      <ReauthMount open={reauthOpen} onOpenChange={setReauthOpen} reauth={reauth} />
    </>
  );
}
