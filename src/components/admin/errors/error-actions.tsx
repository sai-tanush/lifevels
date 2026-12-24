import { Button } from "@/components/ui/button";
import {
  ignoreErrorAction,
  reopenErrorAction,
  resolveErrorAction,
} from "@/server/admin/errors/actions";
import type { AppErrorStatus } from "@/server/system/schema";

export function ErrorActions({
  id,
  status,
}: {
  id: string;
  status: AppErrorStatus;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="admin-error-actions">
      <form action={resolveErrorAction}>
        <input type="hidden" name="id" value={id} />
        <Button
          type="submit"
          size="sm"
          disabled={status === "resolved"}
          data-testid="admin-error-action-resolve"
        >
          Resolve
        </Button>
      </form>
      <form action={ignoreErrorAction}>
        <input type="hidden" name="id" value={id} />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={status === "ignored"}
          data-testid="admin-error-action-ignore"
        >
          Ignore
        </Button>
      </form>
      <form action={reopenErrorAction}>
        <input type="hidden" name="id" value={id} />
        <Button
          type="submit"
          size="sm"
          variant="ghost"
          disabled={status === "open"}
          data-testid="admin-error-action-reopen"
        >
          Reopen
        </Button>
      </form>
    </div>
  );
}
