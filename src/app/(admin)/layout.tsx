import type { Metadata } from "next";
import { requireSuperAdmin } from "@/server/admin/guard";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "Admin",
    template: "%s · Admin · Planvell",
  },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSuperAdmin();
  return (
    <AdminShell
      user={{ id: user.id, email: user.email, name: user.name }}
    >
      {children}
    </AdminShell>
  );
}
