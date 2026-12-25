import * as React from "react";

/** Shared reading layout for /privacy and /terms. The marketing layout supplies header and footer. */
export function LegalDocument({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto w-full max-w-[720px] px-4 py-12 sm:px-6 md:py-16">
      <header className="border-b border-border pb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-text-muted">Legal</p>
        <h1 className="mt-2 text-[30px] font-semibold leading-tight tracking-[-0.02em] text-text">
          {title}
        </h1>
        <p className="mt-2 text-[12px] tabular-nums text-text-muted">Last updated: 2026-12-25</p>
      </header>
      <div className="mt-8 space-y-8 text-[15px] leading-relaxed text-text md:text-[14px]">
        {children}
      </div>
    </article>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function LegalSubheading({ children }: { children: React.ReactNode }) {
  return <h3 className="pt-1 text-[14px] font-semibold leading-snug text-text">{children}</h3>;
}

export function LegalList({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-text-muted">{children}</ul>;
}
