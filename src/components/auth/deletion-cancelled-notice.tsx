"use client";

import * as React from "react";

/** Shows the one-time deletion-cancelled notice and strips the query flag from the URL. */
export function DeletionCancelledNotice() {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("deletion") !== "cancelled") return;
    setVisible(true);
    url.searchParams.delete("deletion");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  if (!visible) return null;
  return (
    <div
      role="status"
      data-testid="deletion-cancelled-notice"
      className="mb-5 rounded-md border border-success/40 bg-success/10 px-3 py-2.5 text-[13px] leading-relaxed text-text md:mb-6"
    >
      Deletion cancelled. Your account is untouched.
    </div>
  );
}
