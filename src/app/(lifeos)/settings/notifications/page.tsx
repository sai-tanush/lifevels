import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bell } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { countPushSubscriptions, getPushSetupStatus } from "@/server/integrations/push";
import { getReminderSettingsView } from "@/server/jobs/reminders";
import { DevicePushSettings, RemindersForm } from "./notifications-settings";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsSettingsPage() {
  const [pushStatus, deviceCount, reminders] = await Promise.all([
    Promise.resolve(getPushSetupStatus()),
    countPushSubscriptions(),
    getReminderSettingsView(),
  ]);

  return (
    <Page width="reading">
      <PageHeader
        icon={Bell}
        title="Notifications"
        description="Reminders that reach your devices."
        actions={
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Settings
          </Link>
        }
      />

      <Section title="This device" description="Push notifications on this device.">
        <DevicePushSettings
          configured={pushStatus.configured}
          publicKey={pushStatus.publicKey}
          deviceCount={deviceCount}
        />
      </Section>

      <Section title="Reminders" description="Choose what fires, and when.">
        <RemindersForm reminders={reminders} />
      </Section>
    </Page>
  );
}
