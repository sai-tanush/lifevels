import { formatDate } from "@/lib/dates";

export type TimelineItem = {
  id: string;
  date: string;
  title: string;
  meta?: string;
  color?: string;
  trailing?: string;
};

export function TimelineList({
  items,
  limit,
}: {
  items: TimelineItem[];
  limit?: number;
}) {
  const visible = limit ? items.slice(0, limit) : items;
  return (
    <ol className="min-w-0">
      {visible.map((item) => (
        <li
          key={item.id}
          className="flex min-w-0 items-start gap-3 border-t border-border py-2.5 first:border-t-0 first:pt-0"
        >
          <span className="hidden w-[86px] shrink-0 pt-0.5 text-[12px] tabular-nums text-text-muted sm:block">
            {formatDate(item.date)}
          </span>
          <span
            className="mt-[6px] h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: item.color ?? "var(--accent)" }}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] leading-snug text-text">{item.title}</p>
            <p className="mt-0.5 flex flex-wrap gap-x-2 text-[12px] text-text-muted">
              <span className="sm:hidden">{formatDate(item.date)}</span>
              {item.meta ? <span>{item.meta}</span> : null}
            </p>
          </div>
          {item.trailing ? (
            <span className="shrink-0 text-[12px] font-medium tabular-nums text-text">
              {item.trailing}
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
