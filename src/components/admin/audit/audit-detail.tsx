import { formatAuditDetail } from "@/lib/audit-detail";

/** Renders redacted audit detail JSON as readable key/value chips with a raw toggle. */
export function AuditDetail({ detailJson }: { detailJson: string }) {
  const view = formatAuditDetail(detailJson);
  if (view.fields.length === 0) return null;
  return (
    <div className="min-w-0 space-y-1" data-testid="admin-audit-detail">
      <ul className="flex flex-wrap gap-1.5" aria-label="Audit detail">
        {view.fields.map((field, index) => (
          <li
            key={`${field.key}-${index}`}
            className="inline-flex max-w-full min-w-0 items-baseline gap-1 rounded-[4px] border border-border bg-bg-subtle px-1.5 py-0.5 text-[11px] leading-snug"
            data-testid="admin-audit-detail-chip"
          >
            <span className="shrink-0 font-medium text-text-muted">{field.label}</span>
            <span
              className="max-w-[220px] truncate font-mono text-text"
              data-testid="admin-audit-detail-value"
              title={field.value}
            >
              {field.value}
            </span>
          </li>
        ))}
      </ul>
      <details className="text-[11px] text-text-muted" data-testid="admin-audit-detail-raw">
        <summary className="cursor-pointer select-none hover:text-text">Raw</summary>
        <code
          className="mt-1 block max-w-[320px] break-all font-mono text-[10px] leading-snug"
          title={view.raw}
        >
          {view.raw}
        </code>
      </details>
    </div>
  );
}
