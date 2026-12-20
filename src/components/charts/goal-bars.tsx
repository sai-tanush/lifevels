import { ProgressBar } from "@/components/lifeos/progress-bar";

export type BarListItem = {
  key: string;
  label: string;
  color: string;
  pct: number;
  valueLabel?: string;
  hint?: string;
};

export function GoalBars({ items }: { items: BarListItem[] }) {
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <li key={item.key} className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-text">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </span>
            <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
              {item.valueLabel ?? `${Math.round(item.pct)}%`}
            </span>
          </div>
          <ProgressBar
            value={Math.max(0, Math.min(100, item.pct))}
            max={100}
            hideLabel
            label={item.label}
            color={item.color}
          />
          {item.hint ? <p className="text-[12px] text-text-muted">{item.hint}</p> : null}
        </li>
      ))}
    </ul>
  );
}
