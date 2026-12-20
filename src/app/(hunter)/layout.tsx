import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "Hunter System",
    template: "%s · Hunter System",
  },
};

export default function HunterLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#05070F] text-[#DCEBFF] selection:bg-[#3FA9FF]/30">
      {children}
    </div>
  );
}
