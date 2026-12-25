import { formatIstDateTime } from "./format";

export function DeletionScheduledChip({
  date,
  testId,
}: {
  date: Date;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className="inline-flex items-center rounded-[4px] border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium text-warning"
    >
      Deletion scheduled for {formatIstDateTime(date)}
    </span>
  );
}
