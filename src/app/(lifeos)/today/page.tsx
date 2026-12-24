import { redirect } from "next/navigation";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const { timezone } = await getAppSettings();
  redirect(`/daily/${todayISO(timezone)}`);
}
