import { redirect } from "next/navigation";
import { AppShell } from "@/components/lifeos/app-shell";
import { WhatsNewGate } from "@/components/onboarding/whats-new-gate";
import { UnauthorizedError, getDb } from "@/server/db/context";

export const dynamic = "force-dynamic";

export default async function LifeOSLayout({ children }: { children: React.ReactNode }) {
  try {
    await getDb();
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/api/auth/session-expired");
    throw error;
  }
  return (
    <>
      <AppShell>{children}</AppShell>
      <WhatsNewGate />
    </>
  );
}
