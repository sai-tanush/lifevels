import { ThemeToggle } from "@/components/lifeos/theme-toggle";
import { ClearOnboardingSession } from "@/components/onboarding/clear-onboarding-session";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-bg-subtle px-4 pb-10 pt-[calc(2.5rem+env(safe-area-inset-top))] text-text">
      <div className="fixed right-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-20 md:right-4 md:top-[calc(1rem+env(safe-area-inset-top))]">
        <ThemeToggle />
      </div>
      <ClearOnboardingSession />
      {children}
    </main>
  );
}
