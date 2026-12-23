import { Megaphone } from "lucide-react";

/** Plain-text maintenance banner shown at the top of every Life OS page. */
export function MaintenanceBanner({ message }: { message: string }) {
  return (
    <div
      role="note"
      aria-label="Maintenance notice"
      data-testid="maintenance-banner"
      className="mb-5 flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5 text-[13px] leading-relaxed text-text md:mb-6"
    >
      <Megaphone
        className="mt-0.5 h-4 w-4 shrink-0 text-warning"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="min-w-0 break-words">{message}</span>
    </div>
  );
}
