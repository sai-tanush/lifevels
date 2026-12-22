"use client";

import * as React from "react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ShowMore } from "@/components/lifeos/show-more";
import { formatDate } from "@/lib/dates";
import { formatMinutesHours } from "./format";
import { useLearningSessions } from "./LearningSessionsContext";

export type LearningSessionItem = {
  id: string;
  date: string;
  minutes: number;
  itemTitle: string | null;
  notes: string | null;
};

const PAGE_SIZE = 20;

export function LearningSessionsList({ sessions }: { sessions: LearningSessionItem[] }) {
  const activity = useLearningSessions();
  const rows = activity ? activity.sessions : sessions;
  const [limit, setLimit] = React.useState(PAGE_SIZE);
  if (rows.length === 0) {
    return <EmptyState title="Nothing yet. Start the timer above or log a session manually." />;
  }
  const visible = rows.slice(0, limit);
  return (
    <div>
      <ul className="divide-y divide-border">
        {visible.map((session) => (
          <li key={session.id} className="py-3 first:pt-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-[13px] font-medium tabular-nums text-text">
                  {formatDate(session.date)}
                </span>
                <span className="text-[13px] tabular-nums text-text">
                  {formatMinutesHours(session.minutes)}
                </span>
                <span className="text-[12px] text-text-muted">
                  {session.itemTitle ?? "General study"}
                </span>
              </div>
            </div>
            {session.notes ? (
              <p className="mt-1 max-w-[600px] whitespace-pre-wrap text-[13px] leading-relaxed text-text-muted">
                {session.notes}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <ShowMore
        shown={visible.length}
        total={rows.length}
        onShowMore={() => setLimit((value) => value + PAGE_SIZE)}
      />
    </div>
  );
}
