import { redirect } from "next/navigation";
import { AppShell } from "@/components/lifeos/app-shell";
import { ErrorBeacon } from "@/components/admin/error-beacon";
import { MaintenanceBanner } from "@/components/admin/system/maintenance-banner";
import { DeletionCancelledNotice } from "@/components/auth/deletion-cancelled-notice";
import { WhatsNewGate } from "@/components/onboarding/whats-new-gate";
import { getMaintenanceBanner } from "@/server/admin/system/maintenance";
import { UnauthorizedError, getDb } from "@/server/db/context";
import { shouldShowWelcome } from "@/lib/onboarding";
import { isAgentEnabled } from "@/lib/agent-enabled";
import { countPendingAgentActions } from "@/server/agent/actions";
import { isHunterEnabled } from "@/server/services/onboarding";
import { getCurrentUser } from "@/server/system/current-user";

export const dynamic = "force-dynamic";

export default async function LifeOSLayout({ children }: { children: React.ReactNode }) {
  let hunterEnabled = true;
  let pendingAgentCount = 0;
  let isOwner = false;
  try {
    await getDb();
    if (await shouldShowWelcome()) redirect("/welcome");
    hunterEnabled = await isHunterEnabled();
    pendingAgentCount = isAgentEnabled() ? await countPendingAgentActions() : 0;
    const user = await getCurrentUser().catch(() => null);
    isOwner = user?.role === "owner";
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/api/auth/session-expired");
    throw error;
  }
  const maintenanceBanner = getMaintenanceBanner();
  return (
    <>
      <AppShell
        hunterEnabled={hunterEnabled}
        pendingAgentCount={pendingAgentCount}
        isOwner={isOwner}
      >
        {maintenanceBanner ? <MaintenanceBanner message={maintenanceBanner} /> : null}
        <DeletionCancelledNotice />
        {children}
      </AppShell>
      <WhatsNewGate />
      <ErrorBeacon />
    </>
  );
}
