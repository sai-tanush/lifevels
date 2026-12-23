import { getCurrentUserId } from "@/server/db/context";
import { findUserById } from "./users";
import type { UserRole } from "./schema";

export type CurrentUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: UserRole;
  createdAt: Date;
  emailVerifiedAt: Date | null;
};

/** The signed-in user for server components, or null outside a user request. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  const user = findUserById(userId);
  if (!user || user.status !== "active") return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    role: user.role,
    createdAt: user.createdAt,
    emailVerifiedAt: user.emailVerifiedAt,
  };
}
