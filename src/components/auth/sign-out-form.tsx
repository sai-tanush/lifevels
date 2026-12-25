"use client";

import * as React from "react";
import { logoutAction } from "@/server/actions/auth";
import { clearOnboardingSession } from "@/lib/tours";

export function SignOutForm({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <form action={logoutAction} className={className} onSubmit={() => clearOnboardingSession()}>
      {children}
    </form>
  );
}
