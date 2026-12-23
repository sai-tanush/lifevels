import { Badge } from "@/components/ui/badge";
import type { AppErrorStatus } from "@/server/system/schema";

const STATUS_LABEL: Record<AppErrorStatus, string> = {
  open: "Open",
  resolved: "Resolved",
  ignored: "Ignored",
};

export function ErrorStatusBadge({
  status,
  regressed = false,
}: {
  status: AppErrorStatus;
  regressed?: boolean;
}) {
  if (regressed) {
    return (
      <Badge
        data-testid="admin-error-status"
        className="bg-danger/10 text-danger"
        title="Recurred after it was resolved"
      >
        Regressed
      </Badge>
    );
  }
  const tone =
    status === "resolved"
      ? "bg-success/10 text-success"
      : status === "open"
        ? "bg-warning/10 text-warning"
        : "bg-bg-muted text-text-muted";
  return (
    <Badge data-testid="admin-error-status" className={tone}>
      {STATUS_LABEL[status] ?? status}
    </Badge>
  );
}
