"use client";

import * as React from "react";

const CHANGED = "matchup:address";
function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange); // back and forward
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The part of the address after "?". Empty on the server, so the page can be drawn there and the first browser render matches. */
export const useSearch = () => React.useSyncExternalStore(subscribe, () => window.location.search, () => "");

/** Tells every useSearch that the address changed without the back button (a link, or a tab). */
export function addressChanged() {
  window.dispatchEvent(new Event(CHANGED));
}
