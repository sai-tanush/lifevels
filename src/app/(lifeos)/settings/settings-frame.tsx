import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  HardDrive,
  Plug,
  SlidersHorizontal,
  Tags,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { cn } from "@/lib/utils";

export type SettingsSectionKey =
  | "preferences"
  | "areas"
  | "integrations"
  | "notifications"
  | "data"
  | "account";

export const SETTINGS_NAV: Array<{
  key: SettingsSectionKey;
  label: string;
  href: string;
  icon: LucideIcon;
}> = [
  { key: "preferences", label: "Preferences", href: "/settings/preferences", icon: SlidersHorizontal },
  { key: "areas", label: "Areas", href: "/settings/areas", icon: Tags },
  { key: "integrations", label: "Integrations", href: "/settings/integrations", icon: Plug },
  { key: "notifications", label: "Notifications", href: "/settings/notifications", icon: Bell },
  { key: "data", label: "Data & backups", href: "/settings/data", icon: HardDrive },
  { key: "account", label: "Account", href: "/settings/account", icon: UserRound },
];

export function SettingsFrame({
  active,
  title,
  description,
  children,
  mobile,
}: {
  active: SettingsSectionKey;
  title: string;
  description: string;
  children: React.ReactNode;
  /** Render a different view on mobile (settings index grouped list). */
  mobile?: React.ReactNode;
}) {
  const icon = SETTINGS_NAV.find((item) => item.key === active)?.icon;

  return (
    <Page>
      <div className="md:grid md:grid-cols-[200px_minmax(0,1fr)] md:items-start md:gap-10">
        <aside aria-label="Settings navigation" className="hidden md:sticky md:top-16 md:block">
          <nav aria-label="Settings sections" className="space-y-0.5">
            {SETTINGS_NAV.map((item) => {
              const Icon = item.icon;
              const current = item.key === active;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-150 ease-out",
                    current
                      ? "bg-bg-muted font-medium text-text"
                      : "text-text-muted hover:bg-bg-subtle hover:text-text",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0">
          {mobile ? (
            <>
              <div className="md:hidden">
                <PageHeader icon={icon} title={title} description={description} />
                {mobile}
              </div>
              <div className="hidden md:block">
                <PageHeader icon={icon} title={title} description={description} />
                {children}
              </div>
            </>
          ) : (
            <>
              <Link
                href="/settings"
                className="mb-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text md:hidden"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Settings
              </Link>
              <PageHeader icon={icon} title={title} description={description} />
              {children}
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
