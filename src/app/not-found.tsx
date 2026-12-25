import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 text-center text-text">
      <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-text-muted">404</p>
      <h1 className="mt-2 text-[20px] font-semibold leading-snug tracking-[-0.01em] text-text">
        This page could not be found.
      </h1>
      <p className="mt-1 max-w-[360px] text-[13px] leading-relaxed text-text-muted">
        The link may be old, or this page isn&rsquo;t available for your account.
      </p>
      <Link
        href="/dashboard"
        className="mt-5 inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-9"
      >
        Back to Lifevels
      </Link>
    </main>
  );
}
