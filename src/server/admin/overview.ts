import { count, gte } from "drizzle-orm";
import { systemDb } from "@/server/system/client";
import { users } from "@/server/system/schema";
import { countFailedLoginsSince, listRecentFailedLogins, type LoginEventSummary } from "./login-events";
import { getOnlineUsers, type OnlineUser } from "./presence";

const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminOverview = {
  totalUsers: number;
  activeNow: number;
  signupsLast7Days: number;
  failedSignInsLast24h: number;
  onlineUsers: OnlineUser[];
  recentFailedSignIns: LoginEventSummary[];
  generatedAt: Date;
};

/** Live metadata for the admin overview cards and "Online now" list. */
export function getAdminOverview(now: Date = new Date()): AdminOverview {
  const onlineUsers = getOnlineUsers();
  const totalUsers =
    systemDb.select({ value: count() }).from(users).get()?.value ?? 0;
  const signupsLast7Days =
    systemDb
      .select({ value: count() })
      .from(users)
      .where(gte(users.createdAt, new Date(now.getTime() - 7 * DAY_MS)))
      .get()?.value ?? 0;
  const failedSignInsLast24h = countFailedLoginsSince(new Date(now.getTime() - DAY_MS));
  return {
    totalUsers,
    activeNow: onlineUsers.length,
    signupsLast7Days,
    failedSignInsLast24h,
    onlineUsers,
    recentFailedSignIns: listRecentFailedLogins(5),
    generatedAt: now,
  };
}
