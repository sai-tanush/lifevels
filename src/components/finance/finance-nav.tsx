"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useScrollableTabs } from "@/components/lifeos/use-scrollable-tabs";

const LINKS = [
  { href: "/finance", label: "Overview" },
  { href: "/finance/transactions", label: "Transactions" },
  { href: "/finance/spending", label: "Spending" },
  { href: "/finance/accounts", label: "Accounts" },
  { href: "/finance/investments", label: "Investments" },
  { href: "/finance/budgets", label: "Budgets" },
  { href: "/finance/savings", label: "Savings" },
  { href: "/finance/recurring", label: "Recurring" },
  { href: "/finance/categories", label: "Categories" },
  { href: "/finance/import", label: "Import" },
];

export function FinanceNav() {
  const pathname = usePathname();
  const navRef = React.useRef<HTMLElement>(null);
  const activeRef = React.useRef<HTMLAnchorElement>(null);
  const { tailSpacer, maskImage } = useScrollableTabs({
    activeKey: pathname,
    navRef,
    activeRef,
  });

  return (
    <nav
      ref={navRef}
      aria-label="Finance"
      data-tour="finance-nav"
      style={{ maskImage, WebkitMaskImage: maskImage }}
      className="-mx-4 -mt-2 mb-8 flex flex-nowrap items-center gap-x-4 overflow-x-auto border-b border-border px-4 [scroll-padding-left:16px] [scroll-snap-type:x_proximity] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden md:-mx-1 md:mb-10 md:px-1"
    >
      {LINKS.map((link) => {
        const active =
          link.href === "/finance" ? pathname === "/finance" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            ref={active ? activeRef : undefined}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap border-b-2 px-0.5 text-[13px] font-medium transition-colors duration-150 ease-out [scroll-snap-align:start] lg:min-h-9",
              active
                ? "border-text text-text"
                : "border-transparent text-text-muted hover:text-text",
            )}
          >
            {link.label}
          </Link>
        );
      })}
      {tailSpacer > 0 ? (
        <span aria-hidden="true" className="shrink-0" style={{ width: tailSpacer }} />
      ) : null}
    </nav>
  );
}
