"use client";

import { ErrorFallback } from "@/components/admin/errors/error-fallback";

export default function LifeOSError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorFallback error={error} reset={reset} />;
}
