import Link from "next/link";
import { formatINR } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { groupByInvestmentType, isValuationStale, valuationUpdatedLabel } from "./investment-utils";
import type { HoldingItem } from "./types";

function gainText(gainPct: number | null): string {
  if (gainPct === null) return "—";
  if (gainPct === 0) return "0%";
  return `${gainPct > 0 ? "+" : ""}${formatPercent(gainPct)}`;
}

function HoldingRow({
  item,
  today,
  showStaleHint,
}: {
  item: HoldingItem;
  today: string;
  showStaleHint: boolean;
}) {
  const stale = showStaleHint && isValuationStale(item.lastValuationDate, today);
  const gainTone =
    item.gainPct == null || item.gainPct === 0
      ? "text-text-muted"
      : item.gainPct > 0
        ? "text-success"
        : "text-danger";
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href={`/finance/investments/${item.id}`}
            className="inline-flex min-h-11 min-w-11 max-w-full items-center text-[14px] font-medium text-text underline-offset-4 transition-colors duration-150 ease-out hover:text-accent-text hover:underline md:min-h-0"
          >
            <span className="truncate">{item.name}</span>
          </Link>
          <p className="text-[12px] text-text-muted">
            {[item.platform, valuationUpdatedLabel(item.lastValuationDate)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {stale ? (
            <Link
              href={`/finance/investments/${item.id}`}
              className="inline-flex min-h-11 items-center text-[12px] font-medium text-text-muted underline-offset-4 transition-colors duration-150 ease-out hover:text-text hover:underline md:min-h-0"
            >
              Update value
            </Link>
          ) : null}
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="text-[14px] font-medium text-text">{formatINR(item.valuePaise)}</p>
          <p className="text-[12px] text-text-muted">Invested {formatINR(item.investedPaise)}</p>
          <p className={`text-[12px] ${gainTone}`}>{gainText(item.gainPct)}</p>
        </div>
      </div>
    </li>
  );
}

export function HoldingsList({
  items,
  today,
  showStaleHint = true,
}: {
  items: HoldingItem[];
  today: string;
  showStaleHint?: boolean;
}) {
  if (items.length === 0) return null;
  const groups = groupByInvestmentType(items);
  return (
    <div className="space-y-7">
      {groups.map((group) => (
        <div key={group.type}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h3 className="text-[13px] font-medium text-text-muted">{group.label}</h3>
            <span className="text-[12px] tabular-nums text-text-muted">
              {group.items.length} · {formatINR(group.valuePaise)}
            </span>
          </div>
          <ul className="divide-y divide-border/70 border-t border-border">
            {group.items.map((item) => (
              <HoldingRow
                key={item.id}
                item={item}
                today={today}
                showStaleHint={showStaleHint}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
