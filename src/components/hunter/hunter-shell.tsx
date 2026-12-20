"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Dumbbell,
  ScrollText,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Rank } from "@/lib/xp";
import { RankBadge } from "./rank-badge";
import { XPBar } from "./xp-bar";
import { PenaltyBanner } from "./penalty-banner";
import { useHunterSystem } from "./system-provider";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Status", href: "/gym", icon: Activity },
  { label: "Quest", href: "/gym/quest", icon: ScrollText },
  { label: "Log", href: "/gym/log", icon: Dumbbell },
  { label: "Records", href: "/gym/records", icon: Trophy },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/gym") return pathname === "/gym";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function HunterShell({
  player,
  penaltyDebt,
  children,
}: {
  player: {
    level: number;
    rank: Rank;
    title: string;
    xpInto: number;
    xpNext: number;
    xpTotal: number;
  };
  penaltyDebt: number | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { soundEnabled, toggleSound } = useHunterSystem();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-[#3FA9FF]/25 bg-[#05070F]/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-2 px-3 sm:px-4 md:gap-4 md:px-6">
          <Link
            href="/dashboard"
            className="hunter-display inline-flex h-11 shrink-0 items-center gap-1.5 border border-[#3FA9FF]/25 px-2 text-[12px] font-semibold text-[#8FA9CC] transition-colors duration-150 hover:border-[#3FA9FF]/60 hover:bg-[#3FA9FF]/10 hover:text-[#DCEBFF] md:px-3"
            aria-label="Back to Life OS"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span className="hidden sm:inline">Life OS</span>
          </Link>

          <span className="hunter-display hidden text-[13px] font-bold tracking-[0.18em] text-[#DCEBFF]/80 xl:inline">
            Hunter System
          </span>

          <nav aria-label="Hunter System" className="hidden items-center gap-0.5 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "hunter-display relative inline-flex h-11 items-center px-2.5 text-[12px] font-semibold transition-colors duration-150 lg:px-3",
                    active
                      ? "text-[#3FA9FF]"
                      : "text-[#8FA9CC] hover:bg-[#3FA9FF]/8 hover:text-[#DCEBFF]",
                  )}
                >
                  {item.label}
                  {active ? (
                    <span
                      className="absolute inset-x-2 bottom-0 h-[2px] bg-[#3FA9FF] shadow-[0_0_10px_rgba(63,169,255,0.8)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 md:flex-none md:gap-3">
            <span className="hunter-mono shrink-0 text-[11px] font-bold text-[#DCEBFF] sm:text-[12px]">
              LV {player.level}
            </span>
            <RankBadge rank={player.rank} size="sm" />
            <XPBar
              value={player.xpInto}
              max={player.xpNext}
              color="#F5C451"
              height={7}
              hideLabels
              className="min-w-[44px] max-w-[200px] flex-1 md:w-[150px] md:flex-none lg:w-[190px]"
            />
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? "Mute system sounds" : "Unmute system sounds"}
              title={soundEnabled ? "Sound on" : "Sound off"}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-[#3FA9FF]/25 text-[#8FA9CC] transition-colors duration-150 hover:border-[#3FA9FF]/60 hover:bg-[#3FA9FF]/10 hover:text-[#DCEBFF]"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1120px] flex-1 px-3 pt-5 pb-28 sm:px-4 md:px-6 md:pt-8 md:pb-14">
        {penaltyDebt !== null ? <PenaltyBanner debt={penaltyDebt} className="mb-5" /> : null}
        {children}
      </main>

      <nav
        aria-label="Hunter System sections"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[#3FA9FF]/30 bg-[#05070F]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-[58px] flex-col items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] transition-colors duration-150",
                active ? "text-[#3FA9FF]" : "text-[#8FA9CC] hover:text-[#DCEBFF]",
              )}
            >
              {active ? (
                <span
                  className="absolute inset-x-5 top-0 h-[2px] bg-[#3FA9FF] shadow-[0_0_10px_rgba(63,169,255,0.8)]"
                  aria-hidden="true"
                />
              ) : null}
              <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span className="hunter-display">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
