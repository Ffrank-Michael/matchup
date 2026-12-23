"use client";

import * as React from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/** The part of the address after "?". Empty on the server, so the page can be drawn there and the first browser render matches. */
export const useSearch = () => React.useSyncExternalStore(subscribe, () => window.location.search, () => "");
