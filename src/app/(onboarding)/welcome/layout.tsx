import type { Metadata } from "next";
import { ThemeToggle } from "@/components/lifeos/theme-toggle";

export const metadata: Metadata = {
  title: "Set up Planvell",
};

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-text">
      <div className="fixed right-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-40 md:right-4 md:top-[calc(1rem+env(safe-area-inset-top))]">
        <ThemeToggle />
      </div>
      {children}
    </div>
  );
}
