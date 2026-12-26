import Link from "next/link";
import { BrandMark } from "@/components/lifeos/brand";
import { ThemeToggle } from "@/components/lifeos/theme-toggle";
import { ClearOnboardingSession } from "@/components/onboarding/clear-onboarding-session";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-bg-subtle px-4 pb-10 pt-[calc(2.5rem+env(safe-area-inset-top))] text-text">
      <Link
        href="/"
        className="fixed left-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-20 flex h-11 items-center gap-2 rounded-md px-2 text-[14px] font-semibold tracking-[-0.01em] text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:left-4 md:top-[calc(1rem+env(safe-area-inset-top))]"
      >
        <BrandMark />
        <span>Lifevels</span>
      </Link>
      <div className="fixed right-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-20 md:right-4 md:top-[calc(1rem+env(safe-area-inset-top))]">
        <ThemeToggle />
      </div>
      <ClearOnboardingSession />
      {children}
    </main>
  );
}
