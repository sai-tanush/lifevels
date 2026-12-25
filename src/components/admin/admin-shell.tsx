"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/lifeos/brand";
import { ThemeToggle } from "@/components/lifeos/theme-toggle";
import { signInErrorMessage } from "@/lib/auth/google-signin";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, type AdminNavItem } from "./admin-nav";

function isActive(pathname: string, item: AdminNavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AdminShell({
  children,
  user,
  demoLoaded = false,
}: {
  children: React.ReactNode;
  user: { id: string; email: string; name: string | null };
  demoLoaded?: boolean;
}) {
  const pathname = usePathname();
  const [reauthError, setReauthError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReauthError(signInErrorMessage(params.get("reauth_error")));
  }, [pathname]);

  const renderNavLink = (item: AdminNavItem, mobile: boolean) => {
    const Icon = item.icon;
    const active = isActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          mobile
            ? "flex h-11 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors duration-150 ease-out"
            : "flex h-11 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-150 ease-out lg:h-8",
          active
            ? "bg-bg-muted font-medium text-text"
            : "text-text-muted hover:bg-bg-muted hover:text-text",
        )}
      >
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="whitespace-nowrap">{item.label}</span>
      </Link>
    );
  };

  const navLinks = (mobile: boolean) => ADMIN_NAV.map((item) => renderNavLink(item, mobile));

  return (
    <div className="min-h-dvh bg-bg text-text">
      <aside
        aria-label="Admin navigation"
        className="fixed bottom-0 left-0 top-[env(safe-area-inset-top)] z-30 hidden w-60 flex-col border-r border-border bg-bg-subtle md:flex"
      >
        <div className="flex h-14 shrink-0 items-center px-4">
          <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
            <BrandMark />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold tracking-[-0.01em] text-text">
                Lifevels
              </span>
              <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                Admin
              </span>
            </span>
          </Link>
        </div>

        <nav aria-label="Admin sections" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <ul className="space-y-0.5">
            {ADMIN_NAV.map((item) => (
              <li key={item.href}>{renderNavLink(item, false)}</li>
            ))}
          </ul>
        </nav>

        <div className="shrink-0 space-y-2 border-t border-border p-2">
          <div className="flex min-w-0 items-center gap-2 px-1" title={user.email}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bg-muted text-text-muted">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[12px] text-text-muted">
              {user.email}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <Link
              href="/dashboard"
              className="flex h-11 items-center gap-2 rounded-md px-2 text-[12px] text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text lg:h-8"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              Back to Lifevels
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col md:pl-60">
        <header className="sticky top-0 z-20 border-b border-border bg-bg md:hidden">
          <div className="flex h-12 items-center gap-2 px-4">
            <Link href="/admin" className="flex items-center gap-2">
              <BrandMark />
              <span className="text-[13px] font-semibold text-text">Lifevels Admin</span>
            </Link>
            <div className="ms-auto flex items-center gap-1">
              <Link
                href="/dashboard"
                aria-label="Back to Lifevels"
                className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted hover:bg-bg-muted hover:text-text"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <ThemeToggle />
            </div>
          </div>
          <nav
            aria-label="Admin sections"
            className="flex gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none]"
          >
            {navLinks(true)}
          </nav>
        </header>

        <main className="@container flex-1 px-4 pb-16 pt-6 md:px-12 md:pt-12 lg:px-16">
          <div className="mx-auto w-full max-w-[1120px]">
            {reauthError ? (
              <div
                role="alert"
                data-testid="admin-reauth-error"
                className="mb-5 rounded-md border border-danger/40 bg-danger/10 px-3 py-2.5 text-[13px] leading-snug text-danger md:mb-6"
              >
                {reauthError}
              </div>
            ) : null}
            {demoLoaded ? (
              <div
                role="status"
                data-testid="admin-demo-banner"
                className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5 text-[13px] leading-snug text-text md:mb-6"
              >
                <span className="font-medium">Demo data is loaded.</span>
                <span className="text-text-muted">
                  Sample accounts and activity are in the system database only.
                </span>
                <Link
                  href="/admin/system#demo-data"
                  className="text-text underline underline-offset-2 hover:text-accent-text"
                >
                  Manage in System
                </Link>
              </div>
            ) : null}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
