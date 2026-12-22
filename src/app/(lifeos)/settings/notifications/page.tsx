import type { Metadata } from "next";
import { Section } from "@/components/lifeos/section";
import { countPushSubscriptions, getPushSetupStatus } from "@/server/integrations/push";
import { getQuietHours, getReminderSettingsView } from "@/server/jobs/reminders";
import { getPlannedGymDays } from "@/server/agent/checkin";
import { getCurrentUser } from "@/server/system/current-user";
import {
  DevicePushSettings,
  PlannedGymDaysForm,
  QuietHoursForm,
  RemindersForm,
} from "./notifications-settings";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsSettingsPage() {
  const [pushStatus, deviceCount, reminders, user, quietHours, plannedGymDays] =
    await Promise.all([
      Promise.resolve(getPushSetupStatus()),
      countPushSubscriptions(),
      getReminderSettingsView(),
      getCurrentUser(),
      getQuietHours(),
      getPlannedGymDays(),
    ]);
  const isOwner = user?.role === "owner";

  return (
    <SettingsFrame
      active="notifications"
      title="Notifications"
      description="Reminders that reach your devices."
    >

      <div className="divide-y divide-border">
        <div className="pb-8 md:pb-12">
          <Section
            title="This device"
            description="Push notifications on this device."
            className="pb-0 md:pb-0"
          >
            <DevicePushSettings
              configured={pushStatus.configured}
              publicKey={pushStatus.publicKey}
              deviceCount={deviceCount}
              isOwner={isOwner}
            />
          </Section>
        </div>
        <Section title="Reminders" description="Choose what fires, and when.">
          <div className="space-y-6">
            <RemindersForm reminders={reminders} />
            <QuietHoursForm start={quietHours.start} end={quietHours.end} />
            <PlannedGymDaysForm days={plannedGymDays} />
          </div>
        </Section>
      </div>
    </SettingsFrame>
  );
}
