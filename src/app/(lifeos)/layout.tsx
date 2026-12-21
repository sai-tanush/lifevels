import { redirect } from "next/navigation";
import { AppShell } from "@/components/lifeos/app-shell";
import { WhatsNewGate } from "@/components/onboarding/whats-new-gate";
import { UnauthorizedError, getDb } from "@/server/db/context";
import { shouldShowWelcome } from "@/lib/onboarding";
import { isHunterEnabled } from "@/server/services/onboarding";

export const dynamic = "force-dynamic";

export default async function LifeOSLayout({ children }: { children: React.ReactNode }) {
  let hunterEnabled = true;
  try {
    await getDb();
    if (await shouldShowWelcome()) redirect("/welcome");
    hunterEnabled = await isHunterEnabled();
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/api/auth/session-expired");
    throw error;
  }
  return (
    <>
      <AppShell hunterEnabled={hunterEnabled}>{children}</AppShell>
      <WhatsNewGate />
    </>
  );
}
