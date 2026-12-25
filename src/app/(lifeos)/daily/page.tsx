import { redirect } from "next/navigation";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export default async function DailyIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ tour?: string }>;
}) {
  const params = await searchParams;
  const { timezone } = await getAppSettings();
  const tour = params.tour ? `?tour=${encodeURIComponent(params.tour)}` : "";
  redirect(`/daily/${todayISO(timezone)}${tour}`);
}
