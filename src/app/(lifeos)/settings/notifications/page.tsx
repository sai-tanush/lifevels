import type { Metadata } from "next";
import { Section } from "@/components/lifeos/section";
import { countPushSubscriptions, getPushSetupStatus } from "@/server/integrations/push";
import { getReminderSettingsView } from "@/server/jobs/reminders";
import { DevicePushSettings, RemindersForm } from "./notifications-settings";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsSettingsPage() {
  const [pushStatus, deviceCount, reminders] = await Promise.all([
    Promise.resolve(getPushSetupStatus()),
    countPushSubscriptions(),
    getReminderSettingsView(),
  ]);

  return (
    <SettingsFrame
      active="notifications"
      title="Notifications"
      description="Reminders that reach your devices."
    >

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
    </SettingsFrame>
  );
}
