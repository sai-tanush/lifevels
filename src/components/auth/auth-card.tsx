import * as React from "react";
import { BrandMark } from "@/components/lifeos/brand";

export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: string;
}) {
  return (
    <div className="w-full max-w-[360px]">
      <div className="rounded-lg border border-border bg-bg p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <BrandMark className="h-9 w-9 text-[13px]" />
          <h1 className="mt-4 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-text">
            {title}
          </h1>
          {description ? (
            <p className="mt-1.5 text-pretty text-[13px] leading-relaxed text-text-muted">
              {description}
            </p>
          ) : null}
        </div>
        <div className="mt-6 space-y-4">{children}</div>
      </div>
      {footer ? (
        <p className="mt-4 text-center text-[11px] text-text-muted">{footer}</p>
      ) : null}
    </div>
  );
}
