import { formatDate } from "@/lib/dates";
import { Section } from "@/components/lifeos/section";
import { getUserUsage } from "@/server/admin/activity/analytics";

/** "Usage, last 30 days" by area for one member (P2 user detail mounts this). */
export function UserUsage({ userId }: { userId: string }) {
  const usage = getUserUsage(userId);
  const max = usage.byArea[0]?.count ?? 0;
  return (
    <Section
      title="Usage, last 30 days"
      description={`Recorded actions by area from ${formatDate(usage.from)} to ${formatDate(usage.to)} (IST). Metadata only — never content.`}
    >
      <div data-testid="admin-user-usage" className="max-w-[640px]">
        {usage.byArea.length === 0 ? (
          <p className="text-[13px] text-text-muted">
            No recorded activity in the last 30 days.
          </p>
        ) : (
          <>
            <ul className="space-y-2.5">
              {usage.byArea.map((row) => {
                const pct = max > 0 ? Math.round((row.count / max) * 100) : 0;
                return (
                  <li
                    key={row.area}
                    data-testid="admin-user-usage-row"
                    className="grid grid-cols-[88px_minmax(0,1fr)_56px] items-center gap-3 text-[13px]"
                  >
                    <span className="truncate text-text">{row.area}</span>
                    <span
                      className="h-2 overflow-hidden rounded-full bg-bg-muted"
                      aria-hidden="true"
                    >
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{ width: `${Math.max(pct, 2)}%` }}
                      />
                    </span>
                    <span className="text-right tabular-nums text-text-muted">
                      {row.count.toLocaleString("en-IN")}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[12px] text-text-muted">
              {usage.total.toLocaleString("en-IN")}{" "}
              {usage.total === 1 ? "action" : "actions"} in the last 30 days.
            </p>
          </>
        )}
      </div>
    </Section>
  );
}
