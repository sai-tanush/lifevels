import { isIP } from "node:net";
import { eq, inArray } from "drizzle-orm";
import { maskEmail } from "@/server/email/mask";
import { AUTH_RATE_LIMITS } from "@/server/system/auth-attempts";
import { systemDb } from "@/server/system/client";
import { authAttempts } from "@/server/system/schema";
import { truncateIp } from "@/server/admin/login-events";

export const AUTH_ATTEMPT_KEY_PREFIXES = {
  loginIp: "login:ip:",
  loginOwner: "login:owner:",
  adminReauth: "admin:reauth:",
  loginEmail: "login:email:",
  signupIp: "signup:ip:",
  waitlistIp: "waitlist:ip:",
  forgotEmail: "forgot:email:",
  forgotIp: "forgot:ip:",
  resendEmail: "resend:email:",
  agentToken: "agent:token:",
  agentSession: "agent:session:",
  agentProposals: "agent:proposals:",
} as const;

const EMAIL_KEY_PREFIXES = [
  AUTH_ATTEMPT_KEY_PREFIXES.loginEmail,
  AUTH_ATTEMPT_KEY_PREFIXES.forgotEmail,
  AUTH_ATTEMPT_KEY_PREFIXES.resendEmail,
];

const IP_KEY_PREFIXES = [
  AUTH_ATTEMPT_KEY_PREFIXES.loginIp,
  AUTH_ATTEMPT_KEY_PREFIXES.signupIp,
  AUTH_ATTEMPT_KEY_PREFIXES.waitlistIp,
  AUTH_ATTEMPT_KEY_PREFIXES.forgotIp,
];

// Mirrors src/server/agent/http-auth.ts (imported here would pull request auth).
const AGENT_REQUEST_LIMIT = 60;
const AGENT_PROPOSAL_LIMIT = 20;

export type RateLimitClearScope = "all" | "ip" | "email";

export type ClearRateLimitsResult = {
  scope: RateLimitClearScope;
  cleared: number;
};

function parseIpv4(value: string): number | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return null;
  const parts = value.split(".").map(Number);
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return parts.reduce((total, part) => total * 256 + part, 0);
}

function ipv4InCidr(ip: string, cidr: string): boolean {
  const slash = cidr.indexOf("/");
  if (slash <= 0) return false;
  const network = cidr.slice(0, slash);
  const bitsRaw = cidr.slice(slash + 1);
  if (!/^\d{1,2}$/.test(bitsRaw)) return false;
  const bits = Number(bitsRaw);
  if (bits < 0 || bits > 32) return false;
  const ipNumber = parseIpv4(ip);
  const networkNumber = parseIpv4(network);
  if (ipNumber === null || networkNumber === null) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (0xffffffff << (32 - bits)) >>> 0;
  return ((ipNumber & mask) >>> 0) === ((networkNumber & mask) >>> 0);
}

/** Matches a stored raw key IP against an IP, partial prefix or IPv4/IPv6 CIDR. */
export function ipMatches(rawIp: string, query: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const q = query.trim().toLowerCase();
  if (!ip || !q || ip === "unknown") return false;
  if (q.includes("/")) {
    const [base, bits] = q.split("/");
    if (base && parseIpv4(base) !== null) return ipv4InCidr(ip, q);
    const cleanBase = (base ?? "").replace(/:+$/, "");
    if (!cleanBase) return false;
    if (bits === "" || !/^\d{1,3}$/.test(bits ?? "")) return false;
    return ip === cleanBase || ip.startsWith(`${cleanBase}:`);
  }
  if (parseIpv4(q) !== null) return ip === q;
  if (isIP(q) === 6) return ip === q || ip.startsWith(q);
  if (/^[0-9a-f:.]+$/.test(q)) return ip.startsWith(q);
  return false;
}

function deleteMatchingKeys(
  prefixes: readonly string[],
  matches: (suffix: string) => boolean,
): number {
  const keys = systemDb
    .select({ key: authAttempts.key })
    .from(authAttempts)
    .all()
    .map((row) => row.key)
    .filter((key) =>
      prefixes.some((prefix) => key.startsWith(prefix) && matches(key.slice(prefix.length))),
    );
  if (keys.length === 0) return 0;
  let cleared = 0;
  for (let index = 0; index < keys.length; index += 400) {
    const chunk = keys.slice(index, index + 400);
    cleared += systemDb
      .delete(authAttempts)
      .where(inArray(authAttempts.key, chunk))
      .run().changes;
  }
  return cleared;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Clears rate-limit counters for every key, or those matching an IP prefix or email. */
export function clearAuthAttempts(
  scope: RateLimitClearScope,
  value?: string,
): ClearRateLimitsResult {
  if (scope === "all") {
    const result = systemDb.delete(authAttempts).run();
    return { scope, cleared: result.changes };
  }
  if (scope === "email") {
    const email = normalizeEmail(value ?? "");
    if (!email) return { scope, cleared: 0 };
    return {
      scope,
      cleared: deleteMatchingKeys(EMAIL_KEY_PREFIXES, (suffix) => normalizeEmail(suffix) === email),
    };
  }
  const query = (value ?? "").trim();
  if (!query) return { scope, cleared: 0 };
  return {
    scope,
    cleared: deleteMatchingKeys(IP_KEY_PREFIXES, (suffix) => ipMatches(suffix, query)),
  };
}

export type AuthAttemptDescription = {
  category: string;
  label: string;
  subject: string;
  limit: number | null;
  kind: "ip" | "email" | "opaque" | "other";
};

type KeyRule = {
  prefix: string;
  category: string;
  label: string;
  limit: number;
  kind: "ip" | "email" | "opaque";
};

const KEY_RULES: KeyRule[] = [
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.loginEmail,
    category: "login:email",
    label: "Login · email",
    limit: AUTH_RATE_LIMITS.loginEmail.limit,
    kind: "email",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.loginIp,
    category: "login:ip",
    label: "Login · IP",
    limit: AUTH_RATE_LIMITS.loginIp.limit,
    kind: "ip",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.loginOwner,
    category: "login:owner",
    label: "Owner password · global",
    limit: AUTH_RATE_LIMITS.loginOwner.limit,
    kind: "opaque",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.adminReauth,
    category: "admin:reauth",
    label: "Admin re-auth · user",
    limit: AUTH_RATE_LIMITS.adminReauth.limit,
    kind: "opaque",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.signupIp,
    category: "signup:ip",
    label: "Sign-up · IP",
    limit: AUTH_RATE_LIMITS.signupIp.limit,
    kind: "ip",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.waitlistIp,
    category: "waitlist:ip",
    label: "Waitlist · IP",
    limit: AUTH_RATE_LIMITS.waitlistIp.limit,
    kind: "ip",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.forgotEmail,
    category: "forgot:email",
    label: "Password reset · email",
    limit: AUTH_RATE_LIMITS.forgotEmail.limit,
    kind: "email",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.forgotIp,
    category: "forgot:ip",
    label: "Password reset · IP",
    limit: AUTH_RATE_LIMITS.forgotIp.limit,
    kind: "ip",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.resendEmail,
    category: "resend:email",
    label: "Resend verification · email",
    limit: AUTH_RATE_LIMITS.resendEmail.limit,
    kind: "email",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.agentToken,
    category: "agent:token",
    label: "Agent API · token",
    limit: AGENT_REQUEST_LIMIT,
    kind: "opaque",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.agentSession,
    category: "agent:session",
    label: "Agent API · session",
    limit: AGENT_REQUEST_LIMIT,
    kind: "opaque",
  },
  {
    prefix: AUTH_ATTEMPT_KEY_PREFIXES.agentProposals,
    category: "agent:proposals",
    label: "Agent API · proposals",
    limit: AGENT_PROPOSAL_LIMIT,
    kind: "opaque",
  },
];

/** A safe description of an auth_attempts key; never includes the raw key value. */
export function describeAuthAttemptKey(key: string): AuthAttemptDescription {
  for (const rule of KEY_RULES) {
    if (!key.startsWith(rule.prefix)) continue;
    const suffix = key.slice(rule.prefix.length);
    let subject = "unknown";
    if (rule.kind === "email") {
      subject = suffix ? maskEmail(suffix) : "unknown";
    } else if (rule.kind === "ip") {
      subject = truncateIp(suffix) ?? "unknown";
    } else {
      subject = suffix.length > 6 ? `${suffix.slice(0, 6)}…` : suffix || "unknown";
    }
    return {
      category: rule.category,
      label: rule.label,
      subject,
      limit: rule.limit,
      kind: rule.kind,
    };
  }
  return {
    category: "other",
    label: "Other",
    subject: "hidden",
    limit: null,
    kind: "other",
  };
}

export function isAuthAttemptAtLimit(key: string, count: number): boolean {
  const described = describeAuthAttemptKey(key);
  return described.limit !== null && count >= described.limit;
}

/** Removes one key's counter (used by tests and named-key clears). */
export function clearAuthAttemptKey(key: string): boolean {
  return systemDb.delete(authAttempts).where(eq(authAttempts.key, key)).run().changes > 0;
}
