import { Section } from "@/components/lifeos/section";
import type { ISODate } from "@/lib/dates";
import { getGoogleConnectionStatus } from "@/server/integrations/google";
import { CalendarEventsList } from "./calendar-events-list";

/** Calendar events for a day; renders nothing until Google Calendar is connected. */
export async function CalendarSection({ date, title = "Calendar" }: { date: ISODate; title?: string }) {
  const status = await getGoogleConnectionStatus();
  if (!status.connected) return null;
  return (
    <Section title={title} description="From Google Calendar.">
      <CalendarEventsList date={date} />
    </Section>
  );
}
