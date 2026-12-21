import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Set up Planvell",
};

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-text">
      {children}
    </div>
  );
}
