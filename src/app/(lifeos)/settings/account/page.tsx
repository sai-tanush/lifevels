import type { Metadata } from "next";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Account" };

export default function AccountSettingsPage() {
  return (
    <SettingsFrame active="account" title="Account" description="Sign-in lives in .env.">
      <div className="max-w-[640px] space-y-3 text-[13px] leading-relaxed text-text-muted">
        <p>
          Password and session settings live in{" "}
          <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
            .env
          </code>
          :{" "}
          <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
            APP_PASSWORD
          </code>{" "}
          (hashed at boot) or{" "}
          <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
            APP_PASSWORD_HASH
          </code>
          , plus{" "}
          <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
            SESSION_SECRET
          </code>
          . Changing them needs a server restart.
        </p>
        <p>Signing out from the sidebar clears the session cookie on this device.</p>
      </div>
    </SettingsFrame>
  );
}
