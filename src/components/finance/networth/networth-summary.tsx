import Link from "next/link";
import { Section } from "@/components/lifeos/section";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { Sparkline } from "@/components/charts/sparkline";
import { entityColors } from "@/components/charts/entity-colors";
import { formatINR } from "@/lib/money";
import { formatMonth } from "@/lib/dates";
import type { NetWorth } from "@/lib/ledger";
import type { NetWorthPoint } from "@/server/services/networth";

export function NetWorthSummary({
  netWorth,
  series,
  hasHistory = true,
}: {
  netWorth: NetWorth;
  series: NetWorthPoint[];
  hasHistory?: boolean;
}) {
  const values = series.map((point) => point.netWorthPaise);
  const first = series[0];
  const last = series[series.length - 1];
  const seriesSummary =
    first && last
      ? `Net worth over the last 12 months: ${formatINR(first.netWorthPaise)} in ${formatMonth(first.month, "short")} to ${formatINR(last.netWorthPaise)} in ${formatMonth(last.month, "short")}.`
      : "No net worth history yet.";

  const links = [
    {
      label: "In accounts",
      href: "/finance/accounts",
      paise: netWorth.inAccountsPaise,
      prefix: "",
      muted: false,
    },
    {
      label: "Held for others",
      href: "/finance/accounts",
      paise: netWorth.heldForOthersPaise,
      prefix: "−",
      muted: true,
    },
    {
      label: "Investments",
      href: "/finance/investments",
      paise: netWorth.investmentsPaise,
      prefix: "",
      muted: false,
    },
    {
      label: "Card dues",
      href: "/finance/accounts",
      paise: netWorth.liabilitiesPaise,
      prefix: "−",
      muted: false,
    },
  ];

  return (
    <Section title="Where your money is" description="What you own minus what you owe.">
      <div className="grid gap-x-10 gap-y-5 @min-[560px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div
          className="min-w-0"
          data-testid="net-worth-tile"
          data-net-worth-paise={netWorth.netWorthPaise}
        >
          <span className="text-[12px] font-medium text-text-muted">Net worth</span>
          <p className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-text">
            <ResponsiveMoney paise={netWorth.netWorthPaise} />
          </p>
          <div className="mt-3 flex items-center gap-3">
            <div className="h-8 w-full max-w-[220px]" aria-hidden="true">
              <Sparkline values={values} color={entityColors.netWorth} area />
            </div>
            <span className="shrink-0 text-[12px] text-text-muted">
              {hasHistory ? "Last 12 months" : "Started this month"}
            </span>
          </div>
          <p className="sr-only">{seriesSummary}</p>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
          {links.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="group flex min-h-11 flex-col justify-center rounded-md py-1.5 pr-2 transition-colors duration-150 ease-out hover:bg-bg-subtle"
            >
              <span className="text-[12px] text-text-muted">{link.label}</span>
              <span
                className={`text-[14px] font-medium tabular-nums ${
                  link.muted ? "text-text-muted" : "text-text"
                }`}
              >
                {link.prefix && link.paise !== 0 ? link.prefix : ""}
                <ResponsiveMoney paise={link.paise} />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </Section>
  );
}
