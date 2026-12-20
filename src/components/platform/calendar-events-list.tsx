import * as React from "react";
import type { ISODate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getEventsForDate, type CalendarEventItem } from "@/server/integrations/google";

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  })
    .format(new Date(timestamp))
    .toLowerCase();
}

function timeLabel(event: CalendarEventItem): string {
  if (event.allDay) return "All day";
  return formatTime(event.start);
}

/**
 * Today's (or any date's) cached Google Calendar events, in Asia/Kolkata.
 * Mount inside a page section: `<CalendarEventsList date={today} />`.
 */
export async function CalendarEventsList({
  date,
  className,
}: {
  date: ISODate;
  className?: string;
}) {
  const events = await getEventsForDate(date);

  if (events.length === 0) {
    return (
      <p className={cn("text-[13px] text-text-muted", className)}>
        No calendar events for this day.
      </p>
    );
  }

  return (
    <ul className={cn("space-y-2", className)}>
      {events.map((event) => (
        <li key={event.id} className="flex items-baseline gap-3 text-[13px]">
          <span className="w-[68px] shrink-0 text-right text-[12px] tabular-nums text-text-muted">
            {timeLabel(event)}
          </span>
          <span className="min-w-0 flex-1 break-words text-text">{event.title}</span>
        </li>
      ))}
    </ul>
  );
}
