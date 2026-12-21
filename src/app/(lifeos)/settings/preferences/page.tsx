import type { Metadata } from "next";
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
    </SettingsFrame>
  );
}
