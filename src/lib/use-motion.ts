"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether the person using this has asked for less motion. Read through an
 * external store so it is correct on the first client render and updates live
 * if they change the setting, without a state-setting effect.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    // The server cannot know, and assuming reduced motion means the first
    // paint never animates — which is the safe way round.
    () => true,
  );
}
