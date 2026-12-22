"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeftRight, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ShowMore } from "@/components/lifeos/show-more";
import { formatINR } from "@/lib/money";
import { CategoryIcon } from "../category-icon";
import { groupTransactionsByDate } from "../utils";
import type { ActivityItem } from "./activity";

export function AccountActivity({
  items,
  today,
}: {
  items: ActivityItem[];
  today: string;
}) {
  const [limit, setLimit] = React.useState(20);
  const sliced = items.slice(0, limit);
  const groups = groupTransactionsByDate(sliced, today);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Receipt}
        title="No activity yet."
        description="Log a transaction or move money in."
        action={
          <Button asChild variant="outline" size="sm" className="h-11 lg:h-9">
            <Link href="/finance/transactions?new=1">Add transaction</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div>
      <div className="space-y-5">
        {groups.map((group) => (
          <div key={group.date}>
            <h3 className="mb-1 text-[12px] font-medium text-text-muted">{group.label}</h3>
            <ul className="divide-y divide-border/70 border-y border-border">
              {group.rows.map((item) =>
                item.kind === "transaction" ? (
                  <li key={item.id} className="flex items-center gap-3 py-2.5">
                    <CategoryIcon
                      name={item.categoryName}
                      icon={item.categoryIcon}
                      color={item.categoryColor}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] text-text">
                        {item.note || item.categoryName || "Untitled"}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-text-muted">
                        {[item.categoryName, item.pocketName].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </div>
                    <span
                      className={
                        item.type === "income"
                          ? "shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-success"
                          : "shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-text"
                      }
                    >
                      {item.type === "income" ? "+" : "−"}
                      {formatINR(item.amountPaise)}
                    </span>
                  </li>
                ) : (
                  <li key={item.id} className="flex items-center gap-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-muted text-text-muted">
                      <ArrowLeftRight strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate text-[14px] text-text">{item.label}</span>
                        <Badge>Transfer</Badge>
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-text-muted">
                        {item.note || "Between your places"}
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-text">
                      {item.direction === "in"
                        ? "+"
                        : item.direction === "out"
                          ? "−"
                          : ""}
                      {formatINR(item.amountPaise)}
                    </span>
                  </li>
                ),
              )}
            </ul>
          </div>
        ))}
      </div>
      <ShowMore
        shown={sliced.length}
        total={items.length}
        onShowMore={() => setLimit((value) => value + 20)}
      />
    </div>
  );
}
