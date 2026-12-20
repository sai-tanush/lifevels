import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Settings as SettingsIcon } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { db } from "@/server/db/client";
import { areas } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { AreasManager } from "./areas-manager";
import { PreferencesForm } from "./preferences-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { timezone } = await getAppSettings();
  const areaRows = await db
    .select({
      id: areas.id,
      name: areas.name,
      icon: areas.icon,
      color: areas.color,
      description: areas.description,
    })
    .from(areas)
    .orderBy(asc(areas.sortOrder), asc(areas.name));

  return (
    <Page>
      <PageHeader
        icon={SettingsIcon}
        title="Settings"
        description="Preferences, life areas and account."
      />

      <Section title="Preferences" description="Used for dates, weeks and money across the app.">
        <PreferencesForm timezone={timezone} />
      </Section>

      <Section
        title="Areas"
        description="Six life areas come seeded by default. Rename, recolor or add your own."
      >
        <AreasManager areas={areaRows} />
      </Section>

      <Section
        title="Account"
        description="Single-user access controlled by environment variables."
      >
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
      </Section>
    </Page>
  );
}
