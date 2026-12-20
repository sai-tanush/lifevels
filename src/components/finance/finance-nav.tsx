"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/finance", label: "Overview" },
  { href: "/finance/transactions", label: "Transactions" },
  { href: "/finance/budgets", label: "Budgets" },
  { href: "/finance/savings", label: "Savings" },
  { href: "/finance/recurring", label: "Recurring" },
  { href: "/finance/categories", label: "Categories" },
  { href: "/finance/import", label: "Import" },
];

export function FinanceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Finance" className="-mt-2 mb-8 flex flex-wrap gap-x-4 gap-y-1 border-b border-border md:mb-10">
      {LINKS.map((link) => {
        const active =
          link.href === "/finance" ? pathname === "/finance" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center border-b-2 px-0.5 text-[13px] font-medium transition-colors duration-150 ease-out md:min-h-9",
              active
                ? "border-text text-text"
                : "border-transparent text-text-muted hover:text-text",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
