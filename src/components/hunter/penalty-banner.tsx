import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { SystemPanel } from "./system-panel";

export function PenaltyBanner({
  debt,
  className,
}: {
  debt: number;
  className?: string;
}) {
  return (
    <SystemPanel
      tone="danger"
      pulse
      className={className}
      eyebrow="Penalty Zone"
      title="Penalty Zone Active"
      headerRight={
        <AlertTriangle className="h-5 w-5 text-[#FF4D5E]" strokeWidth={1.75} aria-hidden="true" />
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="sys-msg max-w-[560px] text-[#FFC2C8]" data-tone="danger">
          [WARNING: Yesterday&apos;s Daily Quest was not completed.] Streak reset
          {debt > 0 ? ` · ${debt.toLocaleString("en-IN")} XP debt` : ""}. Clear today&apos;s quest
          to exit the Penalty Zone.
        </p>
        <Link href="/gym/quest" className="hp-btn hp-btn-danger">
          Enter quest
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>
    </SystemPanel>
  );
}
