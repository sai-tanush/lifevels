import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { Bell, ChevronRight, HardDrive, Plug, Settings as SettingsIcon } from "lucide-react";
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
        title="Platform"
        description="Reminders, Google Calendar and data controls."
      >
        <ul className="max-w-[640px] divide-y divide-border border-y border-border">
          {[
            {
              href: "/settings/notifications",
              label: "Notifications",
              hint: "Push reminders for daily quest, habits, journal and budgets",
              icon: Bell,
            },
            {
              href: "/settings/integrations",
              label: "Integrations",
              hint: "Google Calendar connect, calendars and sync",
              icon: Plug,
            },
            {
              href: "/settings/data",
              label: "Data & backups",
              hint: "JSON/CSV export, on-demand backups and job runs",
              icon: HardDrive,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center gap-3 py-2.5 text-[13px] transition-colors duration-150 ease-out hover:text-accent"
                >
                  <Icon className="h-4 w-4 shrink-0 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-text">{item.label}</span>
                    <span className="block text-[12px] text-text-muted">{item.hint}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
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
