import type { Metadata } from "next";
import { getAppSettings } from "@/server/settings";
import { PreferencesForm } from "../preferences-form";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Preferences" };

export default async function PreferencesSettingsPage() {
  const { timezone } = await getAppSettings();

  return (
    <SettingsFrame
      active="preferences"
      title="Preferences"
      description="Dates, weeks and money."
    >
      <div className="max-w-[640px]">
        <PreferencesForm timezone={timezone} />
      </div>
    </SettingsFrame>
  );
}
