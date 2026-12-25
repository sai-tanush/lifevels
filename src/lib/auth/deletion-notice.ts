export const DELETION_NOTICE_PARAM = "deletion";
export const DELETION_CANCELLED = "cancelled";

/** Adds the one-time cancellation notice flag to a same-origin path, preserving its query. */
export function withDeletionCancelledNotice(path: string): string {
  const url = new URL(path, "http://lifevels.local");
  url.searchParams.set(DELETION_NOTICE_PARAM, DELETION_CANCELLED);
  return `${url.pathname}${url.search}${url.hash}`;
}
