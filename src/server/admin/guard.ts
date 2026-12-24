import { notFound } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "@/server/system/current-user";

/** Thrown by admin server actions when the caller is not the super admin. */
export class AdminNotFoundError extends Error {
  readonly code = "not_found";

  constructor() {
    super("Not found.");
    this.name = "AdminNotFoundError";
  }
}

/**
 * The signed-in owner, or null for members, disabled owners and signed-out
 * requests. Callers must treat null as "this page does not exist".
 */
export async function getAdminUser(): Promise<CurrentUser | null> {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "owner") return null;
    return user;
  } catch {
    return null;
  }
}

/** Guards admin pages and layouts: anyone but the active owner gets a 404. */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const user = await getAdminUser();
  if (!user) notFound();
  return user;
}

/** Guards admin server actions with a generic, non-revealing typed error. */
export async function assertSuperAdminAction(): Promise<CurrentUser> {
  const user = await getAdminUser();
  if (!user) throw new AdminNotFoundError();
  return user;
}

/**
 * Guards `/api/admin/**` route handlers. Returns a plain 404 Response for
 * non-owners and null when the caller is the super admin.
 */
export async function requireAdminRoute(request?: Request): Promise<Response | null> {
  void request;
  const user = await getAdminUser();
  if (user) return null;
  return new Response("Not found.", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
