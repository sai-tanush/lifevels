"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { ErrorBeacon } from "@/components/admin/error-beacon";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Button } from "@/components/ui/button";

export function ErrorFallback({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Page width="dashboard">
      <ErrorBeacon error={error} />
      <PageHeader
        icon={AlertTriangle}
        title="Something went wrong"
        description="This view hit an unexpected error. The redacted details were recorded for the owner."
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => reset()}>
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    </Page>
  );
}
