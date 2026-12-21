import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import type { HoldingTypeTotal } from "./types";

const ALLOCATION_COLORS = [
  "var(--accent)",
  "var(--area-blue)",
  "var(--area-green)",
  "var(--area-orange)",
  "var(--area-purple)",
  "var(--area-pink)",
  "var(--area-yellow)",
  "var(--area-red)",
  "var(--area-gray)",
];

export function AllocationChart({ data }: { data: HoldingTypeTotal[] }) {
  const total = data.reduce((sum, item) => sum + item.valuePaise, 0);
  const top = data.slice(0, 5).map((item, index) => ({
    label: item.label,
    valuePaise: item.valuePaise,
    color: ALLOCATION_COLORS[index % ALLOCATION_COLORS.length],
  }));
  const rest = data.slice(5);
  const slices =
    rest.length > 0
      ? [
          ...top,
          {
            label: "Other",
            valuePaise: rest.reduce((sum, item) => sum + item.valuePaise, 0),
            color: "var(--area-gray)",
          },
        ]
      : top;

  const summary = `Allocation by type: ${formatINR(total)} across ${data.length} ${
    data.length === 1 ? "type" : "types"
  }: ${data
    .map(
      (item) =>
        `${item.label} ${total > 0 ? formatPercent((item.valuePaise / total) * 100) : "0%"} (${formatINR(item.valuePaise)})`,
    )
    .join(", ")}.`;

  return (
    <div className="@container">
      <div
        role="img"
        aria-label="Investment allocation by type stacked bar"
        className="mb-4 flex h-2 w-full overflow-hidden rounded-[4px] bg-bg-muted"
      >
        {slices.map((slice) => (
          <span
            key={slice.label}
            className="h-full"
            style={{
              backgroundColor: slice.color,
              width: total > 0 ? `${(slice.valuePaise / total) * 100}%` : "0%",
            }}
          />
        ))}
      </div>
      <ul className="grid gap-x-8 gap-y-1.5 @min-[520px]:grid-cols-2">
        {slices.map((slice) => (
          <li key={slice.label} className="flex min-w-0 items-center gap-2 text-[13px]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: slice.color }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-text">{slice.label}</span>
            <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
              {total > 0 ? formatPercent((slice.valuePaise / total) * 100) : "0%"}
            </span>
            <span className="w-[86px] shrink-0 text-right text-[12px] tabular-nums text-text">
              {formatINR(slice.valuePaise)}
            </span>
          </li>
        ))}
      </ul>
      <p className="sr-only">{summary}</p>
    </div>
  );
}
