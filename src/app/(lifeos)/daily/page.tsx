import { redirect } from "next/navigation";
import { todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function DailyIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ tour?: string }>;
}) {
  const params = await searchParams;
  const tour = params.tour ? `?tour=${encodeURIComponent(params.tour)}` : "";
  redirect(`/daily/${todayISO()}${tour}`);
}
