import {
  Activity,
  AlertTriangle,
  Bot,
  LayoutDashboard,
  ScrollText,
  Server,
  Users,
  type LucideIcon,
} from "lucide-react";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
};

/**
 * The single admin navigation list. Later phases swap page bodies; add or
 * adjust destinations here only.
 */
export const ADMIN_NAV: AdminNavItem[] = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard, exact: true },
  { label: "Users", href: "/admin/users", icon: Users },
  { label: "Activity", href: "/admin/activity", icon: Activity },
  { label: "Errors", href: "/admin/errors", icon: AlertTriangle },
  { label: "Agent logs", href: "/admin/agent-logs", icon: Bot },
  { label: "System", href: "/admin/system", icon: Server },
  { label: "Audit log", href: "/admin/audit", icon: ScrollText },
];
