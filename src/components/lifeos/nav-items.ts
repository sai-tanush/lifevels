import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarDays,
  HeartPulse,
  LayoutDashboard,
  ListChecks,
  NotebookPen,
  Settings,
  Sun,
  Swords,
  Target,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Gym links into the Hunter System, styled as a distinct entry. */
  special?: boolean;
};

export type NavGroup = {
  label?: string;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Today", href: "/daily", icon: Sun },
      { label: "Calendar", href: "/calendar", icon: CalendarDays },
    ],
  },
  {
    label: "Plan",
    items: [
      { label: "Goals", href: "/goals", icon: Target },
      { label: "Tasks", href: "/tasks", icon: ListChecks },
    ],
  },
  {
    label: "Life",
    items: [
      { label: "Hobbies", href: "/hobbies", icon: Activity },
      { label: "Body", href: "/body", icon: HeartPulse },
      { label: "Learning", href: "/learning", icon: BookOpen },
      { label: "Finance", href: "/finance", icon: Wallet },
    ],
  },
  {
    label: "Reflect",
    items: [
      { label: "Reviews", href: "/reviews", icon: NotebookPen },
      { label: "Analytics", href: "/analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Mode",
    items: [{ label: "Gym", href: "/gym", icon: Swords, special: true }],
  },
  {
    items: [{ label: "Settings", href: "/settings", icon: Settings }],
  },
];

export const MOBILE_TABS: NavItem[] = [
  { label: "Today", href: "/daily", icon: Sun },
  { label: "Goals", href: "/goals", icon: Target },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
];
