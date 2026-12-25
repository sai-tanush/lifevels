"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import { AUTH_RATE_LIMITS, hitAuthAttempt } from "./auth-attempts";
import { getPublicSignupMode } from "./public-signup";
import {
  addWaitlistEmail,
  isValidWaitlistEmail,
  normalizeWaitlistEmail,
  normalizeWaitlistSource,
  WAITLIST_OPEN_MESSAGE,
  WAITLIST_RATE_LIMITED_MESSAGE,
  WAITLIST_SUCCESS_MESSAGE,
} from "./waitlist";

export type WaitlistActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  /** True when sign-ups are open, so the form can point at /signup. */
  signupOpen?: boolean;
};

const waitlistSchema = z.object({
  email: z.string().max(254),
  source: z.string().max(64).optional(),
});

export async function joinWaitlist(
  _prev: WaitlistActionState | undefined,
  formData: FormData,
): Promise<WaitlistActionState> {
  const rawEmail = formData.get("email");
  const rawSource = formData.get("source");
  const parsed = waitlistSchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail : "",
    source: typeof rawSource === "string" ? rawSource : undefined,
  });
  if (!parsed.success) {
    return {
      error: friendlyValidationMessage(parsed.error, {
        labels: { email: "Email" },
        fallback: AUTH_MESSAGES.emailInvalid,
      }),
    };
  }

  const email = normalizeWaitlistEmail(parsed.data.email);
  if (!email) return { error: AUTH_MESSAGES.emailRequired };
  if (!isValidWaitlistEmail(email)) return { error: AUTH_MESSAGES.emailInvalid };

  if ((await getPublicSignupMode()) === "open") {
    return { error: WAITLIST_OPEN_MESSAGE, signupOpen: true };
  }

  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const limit = hitAuthAttempt(
    `waitlist:ip:${ip}`,
    AUTH_RATE_LIMITS.waitlistIp.limit,
    AUTH_RATE_LIMITS.waitlistIp.windowMs,
  );
  if (!limit.allowed) return { error: WAITLIST_RATE_LIMITED_MESSAGE };

  addWaitlistEmail({ email, source: normalizeWaitlistSource(parsed.data.source) });
  return { ok: true, message: WAITLIST_SUCCESS_MESSAGE };
}
