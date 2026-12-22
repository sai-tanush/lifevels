import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Orbitron } from "next/font/google";
import "../../components/hunter/hunter.css";
import { getGymPlayer, getHunterName } from "@/server/gamification";
import { ensureGymSystem, getPenaltyState } from "@/server/gamification/quests";
import { HUNTER_NAME_KEY, getSettingValue } from "@/server/gamification/hunterSettings";
import { getAppSettings } from "@/server/settings";
import { UnauthorizedError } from "@/server/db/context";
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

async function loadHunterShell() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  await ensureGymSystem(today);
  const [player, penalty, hunterName, rawName] = await Promise.all([
    getGymPlayer(),
    getPenaltyState(today),
    getHunterName(),
    getSettingValue(HUNTER_NAME_KEY),
  ]);
  return {
    today,
    player,
    penalty,
    hunterName,
    isNewPlayer: player.xpTotal === 0 && !rawName?.trim(),
  };
}

export default async function HunterLayout({ children }: { children: React.ReactNode }) {
  let shell: Awaited<ReturnType<typeof loadHunterShell>>;
  try {
    shell = await loadHunterShell();
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/api/auth/session-expired");
    throw error;
  }
  const { today, player, penalty, hunterName, isNewPlayer } = shell;

  return (
    <div
      className={`${orbitron.variable} hunter-root`}
      data-penalty={penalty.active ? "true" : undefined}
    >
      <div className="hunter-ambient" aria-hidden="true" />
      <SystemProvider>
        <HunterShell
          today={today}
          isNewPlayer={isNewPlayer}
          hunterName={hunterName}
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
