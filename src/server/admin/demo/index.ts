import path from "node:path";
import { and, count, like, ne, notLike, or, type SQL } from "drizzle-orm";
import {
  ADMIN_DEMO_EMAIL_DOMAIN,
  ADMIN_DEMO_MEMBER_COUNT,
  ADMIN_DEMO_ROW_PREFIX,
  ADMIN_DEMO_USER_PREFIX,
  isAdminDemoRowId,
  isAdminDemoUserId,
} from "@/lib/admin-demo";
import { maskEmail } from "@/server/email/mask";
import { recordAdminAudit } from "@/server/admin/audit";
import { resetDbSizeCache } from "@/server/admin/users/db-size";
import { type ActivityAction, type ActivityArea } from "@/server/admin/activity/catalog";
import { systemDb } from "@/server/system/client";
import { usersDirPath } from "@/server/system/paths";
import {
  activityDaily,
  activityEvents,
  agentRuns,
  apiTokens,
  appErrorHits,
  appErrors,
  authTokens,
  emailOutbox,
  jobRunsSystem,
  loginEvents,
  userCredentials,
  userPresence,
  users,
} from "@/server/system/schema";
import { clearUserCache } from "@/server/system/user-cache";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const SEED = 0x5eed2027;
const ROW_LIKE = `${ADMIN_DEMO_ROW_PREFIX}%`;
const USER_LIKE = `${ADMIN_DEMO_USER_PREFIX}%`;

export type AdminDemoCounts = {
  users: number;
  presence: number;
  loginEvents: number;
  activityEvents: number;
  activityDaily: number;
  appErrors: number;
  appErrorHits: number;
  agentRuns: number;
  jobRunRows: number;
  emailOutbox: number;
};

export type AdminDemoStatus = {
  loaded: boolean;
  counts: AdminDemoCounts;
};

export type AdminDemoInput = {
  now?: Date;
  actorId?: string;
  ip?: string | null;
};

export type AdminDemoSeedResult = {
  ok: true;
  status: AdminDemoStatus;
};

export type AdminDemoRemoveResult = {
  ok: true;
  removed: AdminDemoCounts;
  status: AdminDemoStatus;
};

type DemoMember = {
  id: string;
  name: string;
  slug: string;
  signupDaysAgo: number;
  verified: boolean;
  disabled: boolean;
  online: boolean;
  device: "desktop" | "mobile";
  lastSeenMsAgo: number;
  area: string;
};

const MEMBERS: DemoMember[] = [
  {
    id: "demo-meera",
    name: "Meera Sharma",
    slug: "meera.sharma",
    signupDaysAgo: 29,
    verified: true,
    disabled: false,
    online: true,
    device: "desktop",
    lastSeenMsAgo: 35_000,
    area: "Dashboard",
  },
  {
    id: "demo-rohan",
    name: "Rohan Patel",
    slug: "rohan.patel",
    signupDaysAgo: 27,
    verified: true,
    disabled: false,
    online: true,
    device: "mobile",
    lastSeenMsAgo: 95_000,
    area: "Money",
  },
  {
    id: "demo-ananya",
    name: "Ananya Rao",
    slug: "ananya.rao",
    signupDaysAgo: 24,
    verified: true,
    disabled: false,
    online: true,
    device: "desktop",
    lastSeenMsAgo: 215_000,
    area: "Tasks",
  },
  {
    id: "demo-kabir",
    name: "Kabir Singh",
    slug: "kabir.singh",
    signupDaysAgo: 21,
    verified: false,
    disabled: false,
    online: false,
    device: "mobile",
    lastSeenMsAgo: 18 * MINUTE_MS,
    area: "Habits",
  },
  {
    id: "demo-dev",
    name: "Dev Malhotra",
    slug: "dev.malhotra",
    signupDaysAgo: 18,
    verified: true,
    disabled: true,
    online: false,
    device: "desktop",
    lastSeenMsAgo: 10 * DAY_MS,
    area: "Money",
  },
  {
    id: "demo-priya",
    name: "Priya Nair",
    slug: "priya.nair",
    signupDaysAgo: 15,
    verified: true,
    disabled: false,
    online: false,
    device: "mobile",
    lastSeenMsAgo: 47 * MINUTE_MS,
    area: "Today",
  },
  {
    id: "demo-arjun",
    name: "Arjun Mehta",
    slug: "arjun.mehta",
    signupDaysAgo: 12,
    verified: true,
    disabled: false,
    online: false,
    device: "desktop",
    lastSeenMsAgo: 3 * HOUR_MS,
    area: "Tasks",
  },
  {
    id: "demo-sara",
    name: "Sara Khan",
    slug: "sara.khan",
    signupDaysAgo: 9,
    verified: true,
    disabled: false,
    online: false,
    device: "mobile",
    lastSeenMsAgo: 9 * HOUR_MS,
    area: "Gym",
  },
  {
    id: "demo-vikram",
    name: "Vikram Iyer",
    slug: "vikram.iyer",
    signupDaysAgo: 7,
    verified: true,
    disabled: false,
    online: false,
    device: "desktop",
    lastSeenMsAgo: 26 * HOUR_MS,
    area: "Learning",
  },
  {
    id: "demo-nisha",
    name: "Nisha Verma",
    slug: "nisha.verma",
    signupDaysAgo: 5,
    verified: true,
    disabled: false,
    online: false,
    device: "mobile",
    lastSeenMsAgo: 2 * DAY_MS,
    area: "Dashboard",
  },
  {
    id: "demo-farah",
    name: "Farah Ali",
    slug: "farah.ali",
    signupDaysAgo: 3,
    verified: false,
    disabled: false,
    online: false,
    device: "desktop",
    lastSeenMsAgo: 5 * HOUR_MS,
    area: "Goals",
  },
  {
    id: "demo-manav",
    name: "Manav Joshi",
    slug: "manav.joshi",
    signupDaysAgo: 1,
    verified: false,
    disabled: false,
    online: false,
    device: "mobile",
    lastSeenMsAgo: 12 * HOUR_MS,
    area: "Dashboard",
  },
];

type AreaSpec = {
  area: ActivityArea;
  actions: ActivityAction[];
  weight: number;
};

const AREA_SPECS: AreaSpec[] = [
  { area: "Dashboard", actions: ["page.view"], weight: 3 },
  {
    area: "Today",
    actions: ["journal.saved", "today.saved", "win.added", "reflection.saved"],
    weight: 3,
  },
  {
    area: "Tasks",
    actions: ["task.created", "task.updated", "task.completed", "task.deleted"],
    weight: 5,
  },
  { area: "Goals", actions: ["goal.created", "goal.updated", "goal.completed"], weight: 2 },
  { area: "Habits", actions: ["habit.created", "habit.checked", "habit.logged"], weight: 4 },
  {
    area: "Money",
    actions: ["expense.logged", "income.logged", "budget.updated", "savings.logged"],
    weight: 4,
  },
  {
    area: "Learning",
    actions: ["learning.logged", "learning.created", "learning.updated"],
    weight: 2,
  },
  { area: "Body", actions: ["body.logged", "body.targets.updated"], weight: 1 },
  { area: "Gym", actions: ["gym.logged", "gym.workout.started"], weight: 2 },
  { area: "Time Map", actions: ["calendar.synced", "calendar.saved"], weight: 1 },
  { area: "Reviews", actions: ["review.saved"], weight: 1 },
  { area: "Analytics", actions: ["page.view"], weight: 2 },
  { area: "Agent", actions: ["agent.chat", "agent.action"], weight: 2 },
  { area: "Settings", actions: ["settings.updated", "settings.agent.updated"], weight: 1 },
  { area: "Admin", actions: ["page.view"], weight: 1 },
  { area: "Vision", actions: ["page.view"], weight: 1 },
  { area: "Account", actions: ["settings.account.updated"], weight: 1 },
  { area: "Onboarding", actions: ["page.view"], weight: 1 },
  { area: "Other", actions: ["page.view"], weight: 1 },
];

const PEAK_HOURS = [
  7, 8, 8, 9, 9, 10, 10, 11, 12, 13, 14, 16, 17, 18, 19, 19, 20, 20, 21, 21, 22,
] as const;

type ErrorSpec = {
  id: string;
  fingerprint: string;
  source: "client" | "server_action" | "route" | "job" | "email" | "agent";
  name: string;
  message: string;
  stack: string;
  count: number;
  firstSeenMsAgo: number;
  lastSeenMsAgo: number;
  status: "open" | "resolved" | "ignored";
  resolvedMsAgo?: number;
};

const ERROR_SPECS: ErrorSpec[] = [
  {
    id: "demo-error-task-title",
    fingerprint: "demo-fp-task-title",
    source: "client",
    name: "TypeError",
    message: "Cannot read properties of undefined (reading 'title')",
    stack:
      "Route: /tasks?view=today\nTypeError: Cannot read properties of undefined (reading 'title')\n    at TaskList (/app/tasks/page.tsx:42:18)\n    at renderWithHooks (/app/node_modules/react-dom/cjs/react-dom.development.js:1:1)",
    count: 14,
    firstSeenMsAgo: 2 * DAY_MS,
    lastSeenMsAgo: 9 * MINUTE_MS,
    status: "open",
  },
  {
    id: "demo-error-save-task",
    fingerprint: "demo-fp-save-task",
    source: "server_action",
    name: "Error",
    message: "Failed to save task",
    stack:
      "Route: /tasks\nError: Failed to save task\n    at saveTask (/app/tasks/actions.ts:88:11)",
    count: 3,
    firstSeenMsAgo: 5 * DAY_MS,
    lastSeenMsAgo: 4 * DAY_MS,
    status: "resolved",
    resolvedMsAgo: 3 * DAY_MS,
  },
  {
    id: "demo-error-budget",
    fingerprint: "demo-fp-budget",
    source: "route",
    name: "RangeError",
    message: "Invalid time value",
    stack:
      "Route: /finance/budgets\nRangeError: Invalid time value\n    at BudgetList (/app/finance/budgets/page.tsx:27:9)",
    count: 5,
    firstSeenMsAgo: 1 * DAY_MS,
    lastSeenMsAgo: 5 * HOUR_MS,
    status: "open",
  },
  {
    id: "demo-error-sync-calendar",
    fingerprint: "demo-fp-sync-calendar",
    source: "job",
    name: "Error",
    message: "Google Calendar is not connected.",
    stack: "Route: calendar-sync\nError: Google Calendar is not connected.",
    count: 8,
    firstSeenMsAgo: 6 * DAY_MS,
    lastSeenMsAgo: 2 * DAY_MS,
    status: "ignored",
  },
  {
    id: "demo-error-export-pdf",
    fingerprint: "demo-fp-export-pdf",
    source: "server_action",
    name: "Error",
    message: "PDF export timed out while rendering the report",
    stack:
      "Route: /export/pdf\nError: PDF export timed out while rendering the report\n    at renderPdf (/app/export/pdf/route.ts:54:15)",
    count: 7,
    firstSeenMsAgo: 4 * DAY_MS,
    lastSeenMsAgo: 18 * MINUTE_MS,
    status: "open",
    resolvedMsAgo: 2 * DAY_MS,
  },
  {
    id: "demo-error-mail-timeout",
    fingerprint: "demo-fp-mail-timeout",
    source: "email",
    name: "Error",
    message: "Email provider request timed out after 30 seconds",
    stack: "Route: email-outbox\nError: Email provider request timed out after 30 seconds",
    count: 4,
    firstSeenMsAgo: 3 * DAY_MS,
    lastSeenMsAgo: 2 * DAY_MS,
    status: "resolved",
    resolvedMsAgo: 1 * DAY_MS,
  },
  {
    id: "demo-error-strava-refresh",
    fingerprint: "demo-fp-strava-refresh",
    source: "job",
    name: "Error",
    message: "Strava token refresh returned 401",
    stack: "Route: strava-sync\nError: Strava token refresh returned 401",
    count: 2,
    firstSeenMsAgo: 9 * DAY_MS,
    lastSeenMsAgo: 8 * DAY_MS,
    status: "ignored",
  },
  {
    id: "demo-error-csv-import",
    fingerprint: "demo-fp-csv-import",
    source: "route",
    name: "SyntaxError",
    message: "Unexpected token in uploaded CSV row 42",
    stack:
      "Route: /finance/import\nSyntaxError: Unexpected token in uploaded CSV row 42\n    at parseStatement (/app/finance/import/actions.ts:61:7)",
    count: 6,
    firstSeenMsAgo: 1 * DAY_MS,
    lastSeenMsAgo: 2 * HOUR_MS,
    status: "open",
  },
  {
    id: "demo-error-goal-progress",
    fingerprint: "demo-fp-goal-progress",
    source: "agent",
    name: "Error",
    message: "Proposal referenced a goal that no longer exists",
    stack:
      "Route: /api/v1\nError: Proposal referenced a goal that no longer exists\n    at applyProposal (/app/agent/proposals.ts:73:12)",
    count: 3,
    firstSeenMsAgo: 7 * DAY_MS,
    lastSeenMsAgo: 6 * DAY_MS,
    status: "resolved",
    resolvedMsAgo: 5 * DAY_MS,
  },
];

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function istDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDaysIso(isoDay: string, delta: number): string {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return date.toISOString().slice(0, 10);
}

function istAt(isoDay: string, hour: number, minute: number, second = 0): Date {
  return new Date(`${isoDay}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}+05:30`);
}

function istWeekday(isoDay: string): number {
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(istAt(isoDay, 12, 0));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(label);
}

function pick<T>(list: readonly T[], value: number): T {
  return list[Math.min(list.length - 1, Math.max(0, Math.floor(value * list.length)))];
}

function demoEmail(member: DemoMember): string {
  return `${member.slug}@${ADMIN_DEMO_EMAIL_DOMAIN}`;
}

type DemoDataSet = {
  userRows: Array<typeof users.$inferInsert>;
  presenceRows: Array<typeof userPresence.$inferInsert>;
  loginRows: Array<typeof loginEvents.$inferInsert>;
  eventRows: Array<typeof activityEvents.$inferInsert>;
  dailyRows: Array<typeof activityDaily.$inferInsert>;
  errorRows: Array<typeof appErrors.$inferInsert>;
  hitRows: Array<typeof appErrorHits.$inferInsert>;
  runRows: Array<typeof agentRuns.$inferInsert>;
  jobRows: Array<typeof jobRunsSystem.$inferInsert>;
  outboxRows: Array<typeof emailOutbox.$inferInsert>;
};

function buildDemoData(now: Date): DemoDataSet {
  const rng = createRng(SEED);
  const today = istDay(now);
  const todayStart = istAt(today, 0, 0);
  const elapsedToday = Math.max(1000, now.getTime() - todayStart.getTime());
  const prevNow = new Date(now.getTime() - 1000);

  const userRows: Array<typeof users.$inferInsert> = MEMBERS.map((member, index) => {
    const createdDay = addDaysIso(today, -member.signupDaysAgo);
    const createdAt = istAt(createdDay, 9 + (index % 8), (index * 11) % 60);
    const email = demoEmail(member);
    return {
      id: member.id,
      email,
      name: member.name,
      image: null,
      dbPath: path.join(usersDirPath(), `${member.id}.db`),
      role: "member",
      status: member.disabled ? "disabled" : "active",
      createdAt,
      lastLoginAt:
        member.disabled || !member.verified
          ? member.disabled
            ? new Date(now.getTime() - 10 * DAY_MS)
            : null
          : member.online
            ? new Date(now.getTime() - member.lastSeenMsAgo - 2 * MINUTE_MS)
            : new Date(now.getTime() - member.lastSeenMsAgo - 20 * MINUTE_MS),
      emailVerifiedAt: member.verified ? createdAt : null,
      sessionVersion: index % 4 === 0 ? 1 : 0,
    };
  });

  const presenceRows: Array<typeof userPresence.$inferInsert> = MEMBERS.map((member) => ({
    userId: member.id,
    lastSeenAt: new Date(now.getTime() - member.lastSeenMsAgo),
    area: member.area,
    device: member.device,
    updatedAt: now,
  }));

  const activeVerified = MEMBERS.filter((member) => member.verified && !member.disabled);
  const loginRows: Array<typeof loginEvents.$inferInsert> = [];
  let loginSeq = 0;
  const addLogin = (
    row: Omit<typeof loginEvents.$inferInsert, "id" | "emailMasked" | "ipTrunc" | "uaFamily"> & {
      member: DemoMember;
      ipTrunc: string;
      uaFamily: string;
    },
  ) => {
    const { member, ipTrunc, uaFamily, ...rest } = row;
    loginRows.push({
      ...rest,
      id: `demo-login-${loginSeq}`,
      emailMasked: maskEmail(demoEmail(member)),
      ipTrunc,
      uaFamily,
    });
    loginSeq += 1;
  };

  const ips = ["203.0.113.0/24", "198.51.100.0/24", "192.0.2.0/24", "2001:db8:1:2::/48"];
  const uas = ["Chrome desktop", "Safari mobile", "Firefox desktop", "Edge desktop"];
  const failureReasons = [
    "wrong_password",
    "unverified",
    "disabled",
    "rate_limited",
    "not_allowed",
    "failed",
  ] as const;

  for (const member of activeVerified) {
    const signupDay = addDaysIso(today, -member.signupDaysAgo);
    const loginDay = addDaysIso(signupDay, 1);
    if (loginDay <= today) {
      addLogin({
        member,
        userId: member.id,
        method: "google",
        success: true,
        reason: "ok",
        ipTrunc: pick(ips, rng()),
        uaFamily: pick(uas, rng()),
        createdAt: istAt(loginDay, 9 + Math.floor(rng() * 9), Math.floor(rng() * 60)),
      });
    }
  }

  for (let day = 1; day <= 29; day += 1) {
    const dayIso = addDaysIso(today, -day);
    const weekday = istWeekday(dayIso);
    const weekend = weekday === 0 || weekday === 6;
    const eligible = activeVerified.filter((member) => member.signupDaysAgo >= day);
    if (eligible.length === 0) continue;
    const target = Math.min(eligible.length, weekend ? 1 : 2 + (day % 2));
    for (let index = 0; index < target; index += 1) {
      const member = eligible[(day * 2 + index * 3) % eligible.length];
      const method = (day + index) % 2 === 0 ? "google" : "password";
      addLogin({
        member,
        userId: member.id,
        method,
        success: true,
        reason: "ok",
        ipTrunc: pick(ips, rng()),
        uaFamily: pick(uas, rng()),
        createdAt: istAt(dayIso, 8 + Math.floor(rng() * 12), Math.floor(rng() * 60)),
      });
    }
    if (day % 3 === 0) {
      const member = eligible[day % eligible.length];
      addLogin({
        member,
        userId: null,
        method: day % 2 === 0 ? "password" : "google",
        success: false,
        reason: failureReasons[day % failureReasons.length],
        ipTrunc: pick(ips, rng()),
        uaFamily: pick(uas, rng()),
        createdAt: istAt(dayIso, 10 + (day % 9), Math.floor(rng() * 60)),
      });
    }
  }

  for (const member of activeVerified.slice(0, 4)) {
    addLogin({
      member,
      userId: member.id,
      method: member === activeVerified[0] ? "password" : "google",
      success: true,
      reason: "ok",
      ipTrunc: pick(ips, rng()),
      uaFamily: pick(uas, rng()),
      createdAt: new Date(now.getTime() - (5 + activeVerified.indexOf(member) * 37) * MINUTE_MS),
    });
  }

  const recentFailures: Array<{
    member: DemoMember;
    reason: (typeof failureReasons)[number];
    minutesAgo: number;
    method: "google" | "password";
    ua: string;
  }> = [
    {
      member: MEMBERS[0],
      reason: "wrong_password",
      minutesAgo: 14,
      method: "password",
      ua: "Chrome desktop",
    },
    {
      member: MEMBERS[3],
      reason: "unverified",
      minutesAgo: 96,
      method: "password",
      ua: "Safari mobile",
    },
    {
      member: MEMBERS[4],
      reason: "disabled",
      minutesAgo: 230,
      method: "google",
      ua: "Chrome desktop",
    },
    {
      member: MEMBERS[1],
      reason: "rate_limited",
      minutesAgo: 410,
      method: "password",
      ua: "Firefox desktop",
    },
    {
      member: MEMBERS[10],
      reason: "not_allowed",
      minutesAgo: 660,
      method: "google",
      ua: "Edge desktop",
    },
    {
      member: MEMBERS[2],
      reason: "failed",
      minutesAgo: 1100,
      method: "google",
      ua: "Chrome desktop",
    },
  ];
  for (const failure of recentFailures) {
    addLogin({
      member: failure.member,
      userId: null,
      method: failure.method,
      success: false,
      reason: failure.reason,
      ipTrunc: pick(ips, rng()),
      uaFamily: failure.ua,
      createdAt: new Date(now.getTime() - failure.minutesAgo * MINUTE_MS),
    });
  }

  const eventRows: Array<typeof activityEvents.$inferInsert> = [];
  const dailyMap = new Map<
    string,
    { userId: string; day: string; area: ActivityArea; count: number }
  >();
  const coveredAreas = new Set<ActivityArea>();
  let activitySeq = 0;
  const addEvent = (
    member: DemoMember,
    area: ActivityArea,
    action: ActivityAction,
    createdAt: Date,
  ) => {
    const date = createdAt.getTime() > now.getTime() ? prevNow : createdAt;
    eventRows.push({
      id: `demo-activity-${activitySeq}`,
      userId: member.id,
      area,
      action,
      createdAt: date,
    });
    activitySeq += 1;
    coveredAreas.add(area);
    const day = istDay(date);
    const key = `${member.id}|${day}|${area}`;
    const existing = dailyMap.get(key);
    if (existing) existing.count += 1;
    else dailyMap.set(key, { userId: member.id, day, area, count: 1 });
  };

  const weightedAreaSpecs: AreaSpec[] = [];
  for (const spec of AREA_SPECS) {
    for (let i = 0; i < spec.weight; i += 1) weightedAreaSpecs.push(spec);
  }

  for (let dayOffset = 0; dayOffset < 30; dayOffset += 1) {
    const dayIso = addDaysIso(today, -dayOffset);
    const weekday = istWeekday(dayIso);
    const weekend = weekday === 0 || weekday === 6;
    const eligible = MEMBERS.filter(
      (member) => !member.disabled && member.verified && member.signupDaysAgo >= dayOffset,
    );
    if (eligible.length === 0) continue;
    const targetActive = Math.min(eligible.length, weekend ? 3 : 6);
    const startIndex = (dayOffset * 3 + 1) % eligible.length;
    for (let slot = 0; slot < targetActive; slot += 1) {
      const member = eligible[(startIndex + slot) % eligible.length];
      const eventCount = 2 + Math.floor(rng() * 3);
      for (let eventIndex = 0; eventIndex < eventCount; eventIndex += 1) {
        const areaSpec = pick(weightedAreaSpecs, rng());
        const action = pick(areaSpec.actions, rng());
        let createdAt: Date;
        if (dayOffset === 0) {
          const fraction = Math.min(
            0.99,
            (0.05 + rng() * 0.9) * (1 - eventIndex / (eventCount + 1)),
          );
          createdAt = new Date(todayStart.getTime() + Math.floor(elapsedToday * fraction));
        } else {
          const hour = pick(PEAK_HOURS, rng());
          const minute = Math.floor(rng() * 60);
          createdAt = istAt(dayIso, hour, minute);
        }
        addEvent(member, areaSpec.area, action, createdAt);
      }
    }
  }

  for (const spec of AREA_SPECS) {
    if (coveredAreas.has(spec.area)) continue;
    const dayOffset = 2 + (AREA_SPECS.indexOf(spec) % 10);
    const dayIso = addDaysIso(today, -dayOffset);
    const eligible = MEMBERS.filter(
      (member) => !member.disabled && member.verified && member.signupDaysAgo >= dayOffset,
    );
    const member = eligible[AREA_SPECS.indexOf(spec) % eligible.length] ?? activeVerified[0];
    addEvent(
      member,
      spec.area,
      spec.actions[0],
      istAt(dayIso, 10 + (AREA_SPECS.indexOf(spec) % 8), (AREA_SPECS.indexOf(spec) * 7) % 60),
    );
  }

  // Recent activity for the online members.
  addEvent(MEMBERS[0], "Tasks", "task.completed", new Date(now.getTime() - 2 * MINUTE_MS));
  addEvent(MEMBERS[0], "Dashboard", "page.view", new Date(now.getTime() - 1 * MINUTE_MS));
  addEvent(MEMBERS[1], "Money", "expense.logged", new Date(now.getTime() - 5 * MINUTE_MS));
  addEvent(MEMBERS[2], "Habits", "habit.checked", new Date(now.getTime() - 8 * MINUTE_MS));
  addEvent(MEMBERS[2], "Tasks", "task.created", new Date(now.getTime() - 12 * MINUTE_MS));
  addEvent(MEMBERS[5], "Today", "journal.saved", new Date(now.getTime() - 25 * MINUTE_MS));

  const dailyRows: Array<typeof activityDaily.$inferInsert> = Array.from(dailyMap.values()).map(
    (row) => ({
      userId: row.userId,
      day: row.day,
      area: row.area,
      count: row.count,
      updatedAt: now,
    }),
  );

  const hitRows: Array<typeof appErrorHits.$inferInsert> = [];
  const affectedByError = new Map<string, Set<string>>();
  for (const [errorIndex, spec] of ERROR_SPECS.entries()) {
    const hitCount = Math.min(spec.count, 12);
    const first = now.getTime() - spec.firstSeenMsAgo;
    const last = now.getTime() - spec.lastSeenMsAgo;
    const affected = new Set<string>();
    for (let index = 0; index < hitCount; index += 1) {
      const fraction = hitCount === 1 ? 1 : index / (hitCount - 1);
      const at = new Date(first + (last - first) * fraction);
      const member = activeVerified[(errorIndex * 3 + index) % activeVerified.length];
      if (index === hitCount - 1) affected.add(member.id);
      hitRows.push({
        id: `demo-hit-${spec.id.replace(/^demo-error-/, "")}-${index}`,
        errorId: spec.id,
        userId: member.id,
        at,
      });
    }
    affectedByError.set(spec.id, affected);
  }

  const errorRows: Array<typeof appErrors.$inferInsert> = ERROR_SPECS.map((spec) => ({
    id: spec.id,
    fingerprint: spec.fingerprint,
    source: spec.source,
    name: spec.name,
    messageRedacted: spec.message,
    stackRedacted: spec.stack,
    count: Math.max(spec.count, hitRows.filter((hit) => hit.errorId === spec.id).length),
    firstSeen: new Date(now.getTime() - spec.firstSeenMsAgo),
    lastSeen: new Date(now.getTime() - spec.lastSeenMsAgo),
    affectedUsers: affectedByError.get(spec.id)?.size ?? 1,
    status: spec.status,
    resolvedAt:
      spec.resolvedMsAgo === undefined ? null : new Date(now.getTime() - spec.resolvedMsAgo),
  }));

  const runRows: Array<typeof agentRuns.$inferInsert> = [];
  const models = [
    { provider: "openai_compatible", model: "gpt-4o-mini" },
    { provider: "anthropic", model: "claude-sonnet-4" },
  ] as const;
  for (let index = 0; index < 18; index += 1) {
    const member = activeVerified[index % activeVerified.length];
    const modelSpec = models[index % models.length];
    const status: "ok" | "error" | "capped" =
      index % 6 === 0 ? "error" : index % 7 === 3 ? "capped" : "ok";
    const errorCode =
      status === "error" ? "provider_error" : status === "capped" ? "daily_cap" : null;
    const latencyMs =
      status === "capped"
        ? 80 + ((index * 37) % 180)
        : status === "error"
          ? 3200 + ((index * 211) % 2100)
          : 620 + ((index * 137) % 1600);
    const tools =
      status === "capped"
        ? []
        : index % 2 === 0
          ? ["add_task", "list_tasks"]
          : ["add_expense", "get_budget_status"];
    const minutesAgo = index < 10 ? 6 + index * 23 : 24 * 60 + (index - 9) * 5 * 60 + index * 7;
    const autoApplied = status === "ok" && index % 3 === 0;
    runRows.push({
      id: `demo-run-${index}`,
      userId: member.id,
      provider: modelSpec.provider,
      model: modelSpec.model,
      status,
      errorCode,
      latencyMs,
      toolNamesJson: JSON.stringify(tools),
      tokensIn: status === "ok" ? 520 + index * 45 : status === "error" ? 640 : 0,
      tokensOut: status === "ok" ? 190 + index * 17 : 0,
      autoApplied,
      autoAppliedCount: autoApplied ? 1 + (index % 2) : 0,
      proposalsCreated: status === "ok" ? 1 + (index % 3) : 0,
      proposalsConfirmed: status === "ok" ? index % 2 : 0,
      proposalsRejected: status === "ok" && index % 5 === 0 ? 1 : 0,
      proposalsUndone: status === "ok" && index % 4 === 0 ? 1 : 0,
      toolFailuresJson: JSON.stringify(status === "error" ? [tools[0] ?? "add_task"] : []),
      guardHitsJson: JSON.stringify(
        status === "ok" && index % 4 === 0
          ? ["plausibility_ask"]
          : index % 5 === 0
            ? ["money_cap"]
            : [],
      ),
      dailyCap: 20 + (index % 4) * 30,
      callsToday: 1 + (index % 12),
      createdAt: new Date(now.getTime() - minutesAgo * MINUTE_MS),
    });
  }

  const jobRows: Array<typeof jobRunsSystem.$inferInsert> = [
    {
      id: "demo-job-backup",
      jobName: "nightly-backup",
      userId: null,
      startedAt: new Date(now.getTime() - 6 * HOUR_MS),
      finishedAt: new Date(now.getTime() - 6 * HOUR_MS + 2 * MINUTE_MS),
      status: "success",
      messageRedacted: `backup ${istDay(new Date(now.getTime() - 6 * HOUR_MS))}/ (system 96 KB, 12 user db(s) 0 B, total 96 KB)`,
    },
    {
      id: "demo-job-email",
      jobName: "email-outbox",
      userId: null,
      startedAt: new Date(now.getTime() - 10 * MINUTE_MS),
      finishedAt: new Date(now.getTime() - 9 * MINUTE_MS),
      status: "success",
      messageRedacted: "sent 0, failed 0",
    },
    {
      id: "demo-job-auth-purge",
      jobName: "auth-purge",
      userId: null,
      startedAt: new Date(now.getTime() - 4 * HOUR_MS),
      finishedAt: new Date(now.getTime() - 4 * HOUR_MS + 30_000),
      status: "success",
      messageRedacted: "purged 1 token(s), 3 attempt(s)",
    },
    {
      id: "demo-job-retention",
      jobName: "admin-retention",
      userId: null,
      startedAt: new Date(now.getTime() - 5 * HOUR_MS),
      finishedAt: new Date(now.getTime() - 5 * HOUR_MS + 20_000),
      status: "success",
      messageRedacted: "purged 2 login event(s), 0 presence row(s), 11 activity event(s)",
    },
    {
      id: "demo-job-calendar",
      jobName: "calendar-sync",
      userId: "demo-rohan",
      startedAt: new Date(now.getTime() - 1 * HOUR_MS),
      finishedAt: new Date(now.getTime() - 1 * HOUR_MS + 5_000),
      status: "error",
      messageRedacted: "Google Calendar is not connected.",
    },
    {
      id: "demo-job-mf",
      jobName: "mf-nav-refresh",
      userId: "demo-meera",
      startedAt: new Date(now.getTime() - 7 * HOUR_MS),
      finishedAt: new Date(now.getTime() - 7 * HOUR_MS + 1_000),
      status: "skipped",
      messageRedacted: "skipped: NAV refresh is off",
    },
  ];

  const outboxRows: Array<typeof emailOutbox.$inferInsert> = [
    {
      id: "demo-mail-welcome-meera",
      toEmail: demoEmail(MEMBERS[0]),
      template: "welcome",
      variablesJson: "{}",
      userId: MEMBERS[0].id,
      status: "sent",
      attempts: 1,
      nextAttemptAt: now,
      lastError: null,
      providerMessageId: "demo-provider-1",
      createdAt: new Date(now.getTime() - 26 * DAY_MS),
      sentAt: new Date(now.getTime() - 26 * DAY_MS + 5_000),
    },
    {
      id: "demo-mail-password-changed",
      toEmail: demoEmail(MEMBERS[0]),
      template: "password_changed",
      variablesJson: "{}",
      userId: MEMBERS[0].id,
      status: "sent",
      attempts: 1,
      nextAttemptAt: now,
      lastError: null,
      providerMessageId: "demo-provider-2",
      createdAt: new Date(now.getTime() - 5 * DAY_MS),
      sentAt: new Date(now.getTime() - 5 * DAY_MS + 4_000),
    },
    {
      id: "demo-mail-verify-arjun",
      toEmail: demoEmail(MEMBERS[6]),
      template: "verify_email",
      variablesJson: "{}",
      userId: MEMBERS[6].id,
      status: "sent",
      attempts: 1,
      nextAttemptAt: now,
      lastError: null,
      providerMessageId: "demo-provider-3",
      createdAt: new Date(now.getTime() - 12 * DAY_MS),
      sentAt: new Date(now.getTime() - 12 * DAY_MS + 3_000),
    },
    {
      id: "demo-mail-reset-rohan",
      toEmail: demoEmail(MEMBERS[1]),
      template: "password_reset",
      variablesJson: "{}",
      userId: MEMBERS[1].id,
      status: "failed",
      attempts: 3,
      nextAttemptAt: new Date(now.getTime() - 1 * HOUR_MS),
      lastError: "Email provider temporarily unavailable (503).",
      providerMessageId: null,
      createdAt: new Date(now.getTime() - 2 * HOUR_MS),
      sentAt: null,
    },
    {
      id: "demo-mail-verify-kabir",
      toEmail: demoEmail(MEMBERS[3]),
      template: "verify_email",
      variablesJson: "{}",
      userId: MEMBERS[3].id,
      status: "dead",
      attempts: 5,
      nextAttemptAt: now,
      lastError: "Provider rejected the recipient address: mailbox unavailable.",
      providerMessageId: null,
      createdAt: new Date(now.getTime() - 1 * DAY_MS),
      sentAt: null,
    },
  ];

  return {
    userRows,
    presenceRows,
    loginRows,
    eventRows,
    dailyRows,
    errorRows,
    hitRows,
    runRows,
    jobRows,
    outboxRows,
  };
}

type DemoTransaction = Parameters<Parameters<typeof systemDb.transaction>[0]>[0];

function deleteDemoRows(tx: DemoTransaction): void {
  tx.delete(appErrorHits)
    .where(
      or(
        like(appErrorHits.id, ROW_LIKE),
        like(appErrorHits.errorId, ROW_LIKE),
        like(appErrorHits.userId, USER_LIKE),
      ),
    )
    .run();
  tx.delete(appErrors)
    .where(or(like(appErrors.id, ROW_LIKE), like(appErrors.fingerprint, ROW_LIKE)))
    .run();
  tx.delete(activityDaily).where(like(activityDaily.userId, USER_LIKE)).run();
  tx.delete(activityEvents)
    .where(or(like(activityEvents.id, ROW_LIKE), like(activityEvents.userId, USER_LIKE)))
    .run();
  tx.delete(loginEvents)
    .where(or(like(loginEvents.id, ROW_LIKE), like(loginEvents.userId, USER_LIKE)))
    .run();
  tx.delete(userPresence).where(like(userPresence.userId, USER_LIKE)).run();
  tx.delete(agentRuns)
    .where(or(like(agentRuns.id, ROW_LIKE), like(agentRuns.userId, USER_LIKE)))
    .run();
  tx.delete(jobRunsSystem)
    .where(or(like(jobRunsSystem.id, ROW_LIKE), like(jobRunsSystem.userId, USER_LIKE)))
    .run();
  tx.delete(emailOutbox)
    .where(or(like(emailOutbox.id, ROW_LIKE), like(emailOutbox.userId, USER_LIKE)))
    .run();
  tx.delete(apiTokens).where(like(apiTokens.userId, USER_LIKE)).run();
  tx.delete(authTokens).where(like(authTokens.userId, USER_LIKE)).run();
  tx.delete(userCredentials).where(like(userCredentials.userId, USER_LIKE)).run();
  tx.delete(users).where(like(users.id, USER_LIKE)).run();
}

function countValue(where: SQL | undefined): number {
  return systemDb.select({ value: count() }).from(users).where(where).get()?.value ?? 0;
}

function countTable(
  table:
    | typeof userPresence
    | typeof loginEvents
    | typeof activityEvents
    | typeof activityDaily
    | typeof appErrors
    | typeof appErrorHits
    | typeof agentRuns
    | typeof jobRunsSystem
    | typeof emailOutbox,
  where: SQL | undefined,
): number {
  return systemDb.select({ value: count() }).from(table).where(where).get()?.value ?? 0;
}

/** Counts demo-tagged rows only; real accounts and real metadata are never matched. */
export function getAdminDemoStatus(): AdminDemoStatus {
  const counts: AdminDemoCounts = {
    users: countValue(like(users.id, USER_LIKE)),
    presence: countTable(userPresence, like(userPresence.userId, USER_LIKE)),
    loginEvents: countTable(
      loginEvents,
      or(like(loginEvents.id, ROW_LIKE), like(loginEvents.userId, USER_LIKE)),
    ),
    activityEvents: countTable(
      activityEvents,
      or(like(activityEvents.id, ROW_LIKE), like(activityEvents.userId, USER_LIKE)),
    ),
    activityDaily: countTable(activityDaily, like(activityDaily.userId, USER_LIKE)),
    appErrors: countTable(
      appErrors,
      or(like(appErrors.id, ROW_LIKE), like(appErrors.fingerprint, ROW_LIKE)),
    ),
    appErrorHits: countTable(
      appErrorHits,
      or(
        like(appErrorHits.id, ROW_LIKE),
        like(appErrorHits.errorId, ROW_LIKE),
        like(appErrorHits.userId, USER_LIKE),
      ),
    ),
    agentRuns: countTable(
      agentRuns,
      or(like(agentRuns.id, ROW_LIKE), like(agentRuns.userId, USER_LIKE)),
    ),
    jobRunRows: countTable(
      jobRunsSystem,
      or(like(jobRunsSystem.id, ROW_LIKE), like(jobRunsSystem.userId, USER_LIKE)),
    ),
    emailOutbox: countTable(
      emailOutbox,
      or(like(emailOutbox.id, ROW_LIKE), like(emailOutbox.userId, USER_LIKE)),
    ),
  };
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return { loaded: total > 0, counts };
}

/** True when at least one real account exists besides owner accounts. */
export function hasRealUsersBeyondOwner(): boolean {
  const rows = systemDb
    .select({ id: users.id })
    .from(users)
    .where(and(notLike(users.id, USER_LIKE), ne(users.role, "owner")))
    .limit(1)
    .all();
  return rows.length > 0;
}

/**
 * Seeds deterministic demo metadata into system tables only. It never opens,
 * creates or touches any per-user database file. Seeding twice replaces the
 * prior demo set idempotently; real rows are never modified by the data set.
 */
export function seedAdminDemoData(input: AdminDemoInput = {}): AdminDemoSeedResult {
  const now = input.now ?? new Date();
  const data = buildDemoData(now);
  systemDb.transaction((tx) => {
    deleteDemoRows(tx);
    tx.insert(users).values(data.userRows).run();
    tx.insert(userPresence).values(data.presenceRows).run();
    tx.insert(loginEvents).values(data.loginRows).run();
    tx.insert(activityEvents).values(data.eventRows).run();
    tx.insert(activityDaily).values(data.dailyRows).run();
    tx.insert(appErrors).values(data.errorRows).run();
    tx.insert(appErrorHits).values(data.hitRows).run();
    tx.insert(agentRuns).values(data.runRows).run();
    tx.insert(jobRunsSystem).values(data.jobRows).run();
    tx.insert(emailOutbox).values(data.outboxRows).run();
  });
  clearUserCache();
  resetDbSizeCache();
  const status = getAdminDemoStatus();
  recordAdminAudit({
    actorId: input.actorId?.trim() || "system",
    action: "admin.demo.seed",
    targetType: "demo_data",
    targetId: "demo_data",
    detail: {
      members: status.counts.users,
      presence: status.counts.presence,
      loginEvents: status.counts.loginEvents,
      activityEvents: status.counts.activityEvents,
      appErrors: status.counts.appErrors,
      agentRuns: status.counts.agentRuns,
      jobRunRows: status.counts.jobRunRows,
      emailOutbox: status.counts.emailOutbox,
    },
    ip: input.ip ?? null,
    now,
  });
  return { ok: true, status };
}

/**
 * Removes only rows tagged as demo data and demo user ids. Audit rows from
 * seeding/removal and every real account or metadata row are preserved.
 */
export function removeAdminDemoData(input: AdminDemoInput = {}): AdminDemoRemoveResult {
  const now = input.now ?? new Date();
  const removed = getAdminDemoStatus().counts;
  systemDb.transaction((tx) => {
    deleteDemoRows(tx);
  });
  clearUserCache();
  resetDbSizeCache();
  const status = getAdminDemoStatus();
  recordAdminAudit({
    actorId: input.actorId?.trim() || "system",
    action: "admin.demo.remove",
    targetType: "demo_data",
    targetId: "demo_data",
    detail: {
      removedMembers: removed.users,
      removedPresence: removed.presence,
      removedLoginEvents: removed.loginEvents,
      removedActivityEvents: removed.activityEvents,
      removedAppErrors: removed.appErrors,
      removedAgentRuns: removed.agentRuns,
      removedJobRuns: removed.jobRunRows,
      removedEmailOutbox: removed.emailOutbox,
    },
    ip: input.ip ?? null,
    now,
  });
  return { ok: true, removed, status };
}

export {
  ADMIN_DEMO_MEMBER_COUNT,
  ADMIN_DEMO_EMAIL_DOMAIN,
  ADMIN_DEMO_USER_PREFIX,
  isAdminDemoUserId,
  isAdminDemoRowId,
};
