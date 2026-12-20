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
  Vibrate,
  VibrateOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Rank } from "@/lib/xp";
import { RankBadge } from "./rank-badge";
import { XPBar } from "./xp-bar";
import { PenaltyBanner } from "./penalty-banner";
import { formatNumber } from "./format";
import { CountUp } from "./count-up";
import { DailyWelcome, useHunterSystem } from "./system-provider";
import { AwakeningOverlay } from "./awakening-overlay";
import { DevPreviewOverlays, useDevPreviewKind } from "./dev-preview";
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
  today,
  isNewPlayer = false,
  hunterName = "Hunter",
  player,
  penaltyDebt,
  children,
}: {
  today: string;
  isNewPlayer?: boolean;
  hunterName?: string;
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
  const { soundEnabled, toggleSound, hapticsEnabled, toggleHaptics } = useHunterSystem();
  const previewKind = useDevPreviewKind();
  const devPenalty = previewKind === "penalty";
  const showPenalty = penaltyDebt !== null || devPenalty;

  React.useEffect(() => {
    const metas = Array.from(
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    );
    const previous = metas.map((meta) => meta.content);
    let created: HTMLMetaElement | null = null;
    if (metas.length === 0) {
      created = document.createElement("meta");
      created.name = "theme-color";
      created.content = "#05070F";
      document.head.appendChild(created);
    } else {
      for (const meta of metas) meta.content = "#05070F";
    }
    return () => {
      if (created) {
        created.remove();
        return;
      }
      metas.forEach((meta, index) => {
        meta.content = previous[index] ?? "";
      });
    };
  }, [pathname]);

  React.useEffect(() => {
    const root = document.querySelector<HTMLElement>(".hunter-root");
    if (!root) return;
    const cores = navigator.hardwareConcurrency;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lowPower = reduceMotion || (typeof cores === "number" && cores <= 4);
    if (lowPower) root.setAttribute("data-low-power", "true");

    let paused = false;
    let scrollTimer = 0;
    const setPaused = (next: boolean) => {
      if (paused === next) return;
      paused = next;
      if (next) root.setAttribute("data-ambient-paused", "true");
      else root.removeAttribute("data-ambient-paused");
    };
    const onVisibility = () => {
      if (document.hidden) setPaused(true);
      else if (scrollTimer === 0) setPaused(false);
    };
    const onScroll = () => {
      setPaused(true);
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollTimer = 0;
        if (!document.hidden) setPaused(false);
      }, 140);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(scrollTimer);
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="hunter-topbar sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-none md:backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-2 px-3 sm:px-4 md:gap-4 md:px-6">
          <Link
            href="/dashboard"
            className="hunter-display inline-flex h-11 shrink-0 items-center gap-1.5 border border-[#3FA9FF]/25 px-2 text-[12px] font-semibold text-[#8FA9CC] transition-colors duration-200 ease-out hover:border-[#3FA9FF]/60 hover:bg-[#3FA9FF]/10 hover:text-[#DCEBFF] md:px-3"
            aria-label="Back to Life OS"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span className="hidden sm:inline">Life OS</span>
          </Link>

          <span className="hunter-display hidden items-center gap-1.5 text-[13px] font-bold tracking-[0.18em] text-[#DCEBFF]/80 xl:inline-flex">
            <span className="text-[8px] text-[#3FA9FF]" aria-hidden="true">
              ◆
            </span>
            Hunter System
          </span>

          <nav aria-label="Hunter System" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  data-active={active}
                  className="sys-tab"
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 md:flex-none md:gap-2.5">
            <span className="hunter-lv">
              <span className="sr-only">Level {player.level}</span>
              <span className="hunter-lv-kicker" aria-hidden="true">
                LV
              </span>
              <span className="hunter-lv-num" aria-hidden="true">
                <CountUp value={player.level} duration={220} />
              </span>
            </span>
            <RankBadge rank={player.rank} size="sm" />
            <XPBar
              value={player.xpInto}
              max={player.xpNext}
              color="#F5C451"
              height={8}
              hideLabels
              tooltip={`${formatNumber(player.xpInto)} / ${formatNumber(player.xpNext)} XP`}
              className="min-w-[36px] max-w-[200px] flex-1 md:w-[140px] md:flex-none lg:w-[180px]"
            />
            <button
              type="button"
              onClick={toggleHaptics}
              aria-pressed={hapticsEnabled}
              aria-label={hapticsEnabled ? "Turn off haptics" : "Turn on haptics"}
              title={hapticsEnabled ? "Haptics on" : "Haptics off"}
              className={cn(
                "inline-flex h-11 w-11 shrink-0 items-center justify-center border transition-colors duration-200 ease-out",
                hapticsEnabled
                  ? "border-[#3FA9FF]/30 text-[#7CC7FF] hover:border-[#3FA9FF]/60 hover:bg-[#3FA9FF]/10"
                  : "border-[#3FA9FF]/18 text-[#8FA9CC] hover:border-[#3FA9FF]/40 hover:text-[#DCEBFF]",
              )}
            >
              {hapticsEnabled ? (
                <Vibrate className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <VibrateOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? "Mute system sounds" : "Unmute system sounds"}
              title={soundEnabled ? "Sound on" : "Sound off"}
              className={cn(
                "inline-flex h-11 w-11 shrink-0 items-center justify-center border transition-colors duration-200 ease-out",
                soundEnabled
                  ? "border-[#3FA9FF]/30 text-[#7CC7FF] hover:border-[#3FA9FF]/60 hover:bg-[#3FA9FF]/10"
                  : "border-[#3FA9FF]/18 text-[#8FA9CC] hover:border-[#3FA9FF]/40 hover:text-[#DCEBFF]",
              )}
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
        <DailyWelcome today={today} silent={isNewPlayer} />
        {showPenalty ? <PenaltyBanner debt={penaltyDebt ?? 50} className="mb-5" /> : null}
        {children}
      </main>

      <AwakeningOverlay isNewPlayer={isNewPlayer} initialName={hunterName} today={today} />

      <DevPreviewOverlays
        kind={previewKind}
        onClose={() => {
          window.history.replaceState(null, "", window.location.pathname);
        }}
      />

      <nav
        aria-label="Hunter System sections"
        className="sys-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 pb-[env(safe-area-inset-bottom)] backdrop-blur-none md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              data-active={active}
              className="sys-bottom-link relative flex min-h-[58px] flex-col items-center justify-center gap-1 text-[10px] font-semibold tracking-[0.14em] uppercase"
            >
              <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span className="hunter-display">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
