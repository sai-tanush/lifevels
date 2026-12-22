"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => {
    finished: Promise<void>;
    ready: Promise<void>;
  };
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function supportsViewTransitions(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof (document as ViewTransitionDocument).startViewTransition === "function"
  );
}

/**
 * Pushes an internal route. When the browser supports the View Transitions API
 * and the user has not asked for reduced motion, the swap is wrapped in a short
 * crossfade. The callback waits for the new route DOM to commit so the browser
 * captures the destination as the "new" snapshot.
 */
export function useViewTransitionNavigate() {
  const router = useRouter();
  const pathname = usePathname();

  const navigate = React.useCallback(
    (href: string, options?: { replace?: boolean; scroll?: boolean }) => {
      const doc = document as ViewTransitionDocument;
      const target = new URL(href, window.location.href);
      const samePage =
        target.origin === window.location.origin &&
        (target.pathname === pathname ||
          ((target.pathname === "/daily" || target.pathname === "/today") &&
            pathname.startsWith("/daily/")));
      if (
        !supportsViewTransitions() ||
        prefersReducedMotion() ||
        samePage ||
        target.origin !== window.location.origin
      ) {
        if (options?.replace) router.replace(href);
        else router.push(href);
        return;
      }

      const previousPath = pathname;
      const transition = doc.startViewTransition!(() => {
        if (options?.replace) router.replace(href);
        else router.push(href);
        return new Promise<void>((resolve) => {
          const started = performance.now();
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const check = () => {
            if (settled) return;
            const node = document.querySelector("[data-route-key]");
            const currentKey = node?.getAttribute("data-route-key");
            if (
              (currentKey !== undefined && currentKey !== previousPath) ||
              performance.now() - started > 900
            ) {
              finish();
              return;
            }
            window.requestAnimationFrame(check);
          };
          window.requestAnimationFrame(check);
          window.setTimeout(finish, 1000);
        });
      });
      transition?.finished?.catch(() => undefined);
      transition?.ready?.catch(() => undefined);
    },
    [pathname, router],
  );

  return navigate;
}
