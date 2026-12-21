import type { Metadata } from "next";
import { Section } from "@/components/lifeos/section";
import { TourSettings } from "@/components/onboarding/tours/tour-settings";
import { getAppSettings } from "@/server/settings";
import { isHunterEnabled } from "@/server/services/onboarding";
import { PreferencesForm } from "../preferences-form";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Preferences" };

export default async function PreferencesSettingsPage() {
  const [{ timezone }, hunterEnabled] = await Promise.all([getAppSettings(), isHunterEnabled()]);

  return (
    <SettingsFrame
      active="preferences"
      title="Preferences"
      description="Dates, weeks and money."
    >
      <div className="max-w-[640px]">
        <PreferencesForm timezone={timezone} hunterEnabled={hunterEnabled} />
      </div>
      <div className="mt-8 max-w-[640px] md:mt-12">
        <Section title="Product tours" description="Take a short tour again, or replay them all.">
          <TourSettings />
        </Section>
      </div>
    </SettingsFrame>
  );
}
