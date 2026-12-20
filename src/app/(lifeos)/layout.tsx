import { AppShell } from "@/components/lifeos/app-shell";

export const dynamic = "force-dynamic";

export default function LifeOSLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
