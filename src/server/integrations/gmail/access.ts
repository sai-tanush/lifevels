import { getCurrentUser } from "@/server/system/current-user";
import type { UserRole } from "@/server/system/schema";
import { isGmailAlertsEnabled } from "./config";

export class GmailAlertsAccessError extends Error {
  readonly status = 404;

  constructor(message = "Gmail alerts are not available.") {
    super(message);
    this.name = "GmailAlertsAccessError";
  }
}

export type GmailAccess = {
  enabled: boolean;
  userId: string | null;
  role: UserRole | null;
  owner: boolean;
  allowed: boolean;
};

/** Flag + owner role, checked on the server for every Gmail path. */
export async function getGmailAccess(): Promise<GmailAccess> {
  const enabled = isGmailAlertsEnabled();
  if (!enabled) {
    return { enabled: false, userId: null, role: null, owner: false, allowed: false };
  }
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
  try {
    user = await getCurrentUser();
  } catch {
    user = null;
  }
  const owner = user?.role === "owner";
  return {
    enabled,
    userId: user?.id ?? null,
    role: user?.role ?? null,
    owner,
    allowed: owner,
  };
}

export async function requireGmailAlertsAccess(): Promise<GmailAccess> {
  const access = await getGmailAccess();
  if (!access.allowed) throw new GmailAlertsAccessError();
  return access;
}
