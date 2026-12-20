import type { Metadata } from "next";
import { Orbitron } from "next/font/google";
import "../../components/hunter/hunter.css";
import { getGymPlayer } from "@/server/gamification";
import { ensureGymSystem, getPenaltyState } from "@/server/gamification/quests";
import { getAppSettings } from "@/server/settings";
import { todayISO } from "@/lib/dates";
import { SystemProvider } from "@/components/hunter/system-provider";
import { HunterShell } from "@/components/hunter/hunter-shell";

const orbitron = Orbitron({
  subsets: ["latin"],
  weight: ["500", "700", "900"],
  variable: "--font-orbitron",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Hunter System",
    template: "%s · Hunter System",
  },
};

export const dynamic = "force-dynamic";

export default async function HunterLayout({ children }: { children: React.ReactNode }) {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  await ensureGymSystem(today);
  const [player, penalty] = await Promise.all([getGymPlayer(), getPenaltyState(today)]);

  return (
    <div
      className={`${orbitron.variable} hunter-root`}
      data-penalty={penalty.active ? "true" : undefined}
    >
      <div className="hunter-ambient" aria-hidden="true" />
      <SystemProvider>
        <HunterShell
          today={today}
          player={{
            level: player.level,
            rank: player.rank,
            title: player.title,
            xpInto: player.xpInto,
            xpNext: player.xpNext,
            xpTotal: player.xpTotal,
          }}
          penaltyDebt={penalty.active ? penalty.debt : null}
        >
          {children}
        </HunterShell>
      </SystemProvider>
    </div>
  );
}
