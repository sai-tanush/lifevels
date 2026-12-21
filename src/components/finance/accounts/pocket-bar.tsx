import { pocketBarLabel, pocketBarSegments, type AccountBalanceLike } from "./account-utils";

export function PocketBar({
  row,
  className = "",
}: {
  row: Pick<AccountBalanceLike, "pockets" | "unassignedPaise">;
  className?: string;
}) {
  const segments = pocketBarSegments(row);
  if (segments.length === 0) return null;
  const total = segments.reduce((sum, segment) => sum + segment.paise, 0);
  if (total <= 0) return null;
  return (
    <div
      role="img"
      aria-label={pocketBarLabel(row)}
      className={`flex h-1 w-full overflow-hidden rounded-full bg-bg-muted ${className}`}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          className="h-full"
          style={{
            width: `${(segment.paise / total) * 100}%`,
            backgroundColor: segment.colorVar,
            opacity: segment.key === "unassigned" ? 0.35 : 1,
          }}
        />
      ))}
    </div>
  );
}
