import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { ChevronRight } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { isHunterEnabled } from "@/server/services/onboarding";
import { getCurrentUser } from "@/server/system/current-user";
import { InstallLifevelsRow } from "@/components/platform/install-lifevels";
import { PreferencesForm } from "./preferences-form";
import { TourSettings } from "@/components/onboarding/tours/tour-settings";
import { isAgentEnabled } from "@/lib/agent-enabled";
import { SettingsFrame, settingsNavFor, type SettingsSectionKey } from "./settings-frame";

export const metadata: Metadata = { title: "Settings" };

const GROUPS: Array<{ label?: string; keys: SettingsSectionKey[] }> = [
  { label: "General", keys: ["preferences", "areas"] },
  { label: "Platform", keys: ["integrations", "notifications", "agent", "data"] },
  { label: "Account", keys: ["account"] },
];

export default async function SettingsPage() {
  const db = await getDb();
  const [{ timezone }, areaRows, hunterEnabled, user] = await Promise.all([
    getAppSettings(),
    db.select({ id: areas.id }).from(areas).orderBy(asc(areas.name)),
    isHunterEnabled(),
    getCurrentUser().catch(() => null),
  ]);
  const isOwner = user?.role === "owner";

  const values: Record<SettingsSectionKey, string> = {
    preferences: timezone,
    areas: `${areaRows.length} area${areaRows.length === 1 ? "" : "s"}`,
    integrations: "Google Calendar",
    notifications: "Push & reminders",
    agent: "API tokens",
    data: isOwner ? "Export & backups" : "Export",
    account: "Sign-in & password",
  };
  const navByKey = new Map(settingsNavFor(isOwner).map((item) => [item.key, item]));
  const agentEnabled = isAgentEnabled();

  const mobileIndex = (
    <div className="space-y-6">
      {GROUPS.map((group, groupIndex) => (
        <section key={group.label ?? groupIndex}>
          {group.label ? (
            <h2 className="mb-2 px-1 text-[12px] font-medium text-text-muted">{group.label}</h2>
          ) : null}
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-bg">
            {group.keys
              .filter((key) => key !== "agent" || agentEnabled)
              .map((key) => {
                const item = navByKey.get(key);
                if (!item) return null;
                const Icon = item.icon;
                return (
                  <li key={key}>
                    <Link
                      href={item.href}
                      className="flex min-h-[52px] items-center gap-3 px-4 py-3 text-[14px] text-text transition-colors duration-150 ease-out active:bg-bg-subtle"
                    >
                      <Icon
                        className="h-4 w-4 shrink-0 text-text-muted"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      <span className="max-w-[45%] shrink-0 truncate text-right text-[12px] text-text-muted">
                        {values[key]}
                      </span>
                      <ChevronRight
                        className="-mr-1 h-4 w-4 shrink-0 text-text-muted/70"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      <InstallLifevelsRow variant="mobile" />
    </div>
  );

  return (
    <SettingsFrame
      active="preferences"
      title="Settings"
      description="Preferences, life areas and account."
      mobile={mobileIndex}
    >
      <Section title="Preferences" description="Dates, weeks and money.">
        <div className="max-w-[640px]">
          <PreferencesForm timezone={timezone} hunterEnabled={hunterEnabled} />
        </div>
        <div className="mt-8 max-w-[640px] md:mt-12">
          <Section title="Product tours" description="Take a short tour again, or replay them all.">
            <TourSettings />
          </Section>
        </div>
      </Section>
      <InstallLifevelsRow variant="desktop" />
    </SettingsFrame>
  );
}
