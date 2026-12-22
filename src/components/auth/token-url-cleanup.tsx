"use client";

import * as React from "react";

/** Removes a one-time token from the address bar after the page has loaded. */
export function TokenUrlCleanup({ param = "token" }: { param?: string }) {
  React.useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has(param)) return;
      url.searchParams.delete(param);
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, "", next);
    } catch {
      // best effort only
    }
  }, [param]);
  return null;
}
