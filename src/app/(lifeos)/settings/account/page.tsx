import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, ne, notLike } from "drizzle-orm";
import { Download, LogOut, ShieldCheck } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { SignOutForm } from "@/components/auth/sign-out-form";
import { ADMIN_DEMO_USER_PREFIX } from "@/lib/admin-demo";
import { getCurrentUser } from "@/server/system/current-user";
import { systemDb } from "@/server/system/client";
import { hasPasswordCredential } from "@/server/system/credentials";
import { users } from "@/server/system/schema";
import { DeleteAccountSection } from "./delete-account-section";
import { PasswordSection } from "./password-section";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Account" };
export const dynamic = "force-dynamic";

function userInitials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const raw = parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}` : (parts[0] ?? source).slice(0, 2);
  return raw.toUpperCase() || "?";
}

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ updated?: string | string[]; signed_out?: string | string[] }>;
}) {
  const params = (await searchParams) ?? {};
  const updated = typeof params.updated === "string" ? params.updated : "";
  const signedOut = typeof params.signed_out === "string" && params.signed_out === "1";
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/session-expired");

  let ownerBlocked = false;
  if (user.role === "owner") {
    const others =
      systemDb
        .select({ value: count() })
        .from(users)
        .where(and(ne(users.id, user.id), notLike(users.id, `${ADMIN_DEMO_USER_PREFIX}%`)))
        .get()?.value ?? 0;
    ownerBlocked = others > 0;
  }

  const displayName = user.name?.trim() || user.email;
  const hasPassword = hasPasswordCredential(user.id);
  const passwordNotice = signedOut
    ? "Signed out on all other devices."
    : updated === "change"
      ? "Password changed. Other devices were signed out."
      : updated === "set"
        ? "Password set."
        : null;

  return (
    <SettingsFrame active="account" title="Account" description="Your profile, data and sign-in.">
      <Section title="Profile">
        <div className="flex max-w-[640px] items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-muted text-[16px] font-medium text-text-muted">
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.image}
                alt=""
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span aria-hidden="true">{userInitials(user.name, user.email)}</span>
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-medium text-text" title={displayName}>
              {displayName}
            </p>
            <p className="truncate text-[13px] text-text-muted" title={user.email}>
              {user.email}
            </p>
            <p className="mt-0.5 text-[12px] text-text-muted">
              {user.emailVerifiedAt ? "Email verified" : "Email not verified"}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <SignOutForm>
            <Button type="submit" variant="outline" size="sm">
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Sign out
            </Button>
          </SignOutForm>
          {user.role === "owner" ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Admin
              </Link>
            </Button>
          ) : null}
        </div>
      </Section>

      <Section
        title="Password"
        description={
          hasPassword
            ? "Change your password or sign out other devices."
            : "Add a password so you can sign in without Google."
        }
      >
        <PasswordSection hasPassword={hasPassword} notice={passwordNotice} />
      </Section>

      <Section title="Your data" description="A full copy of everything in your account.">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/json" download>
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Download my data (JSON)
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/csv" download>
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Download my data (CSV)
            </a>
          </Button>
        </div>
        <p className="mt-3 max-w-[640px] text-[12px] leading-relaxed text-text-muted">
          Your export includes only your own tasks, goals, finance and settings. Store it somewhere
          private.
        </p>
      </Section>

      <Section
        title="Privacy"
        description="What the owner of this Lifevels can see — and what they never can."
      >
        <div
          className="max-w-[640px] space-y-3 text-[13px] leading-relaxed text-text-muted"
          data-testid="account-privacy-note"
        >
          <p>
            The owner of this Lifevels can see a small amount of metadata about how you use the app:
            that you signed in, when you were last active, which area of the app you used and how
            often, errors the app reported, how many assistant runs happened and how they ended, and
            whether account emails were delivered.
          </p>
          <p>
            They never see your tasks, goals, notes, journal, money, chat text or API keys. Your
            planner content stays in your own database and is not part of the admin area.
          </p>
        </div>
      </Section>

      <Section title="Delete account" description="Deleted 24 hours after you confirm.">
        <DeleteAccountSection
          email={user.email}
          ownerBlocked={ownerBlocked}
          hasPassword={hasPassword}
        />
      </Section>
    </SettingsFrame>
  );
}
