"use client";

import { useSearchParams } from "next/navigation";
import * as React from "react";

import { tabForKey, tabHref, TABS, type TabKey } from "@/lib/market-links";
import { addressChanged } from "@/lib/use-search";
import { cn } from "@/lib/utils";

import { INK } from "./tile";

function Sync() {
  const search = useSearchParams().toString();
  React.useEffect(addressChanged, [search]);
  return null;
}
/** Tells the page when a link inside the site (the logo) changed the address. */
export const AddressSync = () => (
  <React.Suspense fallback={null}>
    <Sync />
  </React.Suspense>
);

function openTab(key: TabKey) {
  window.history.pushState(null, "", tabHref(key)); // no reload; Next.js keeps its router in step with this
  addressChanged();
}

export const tabId = (key: TabKey) => `tab-${key}`;
export const PANEL_ID = "market-panel";

/** The four tabs, kept in the address: one row that scrolls sideways on a phone. Arrow keys, Home and End move between them. */
export function HomeTabs({ tab }: { tab: TabKey }) {
  const row = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = document.getElementById(tabId(tab));
    if (row.current && el) row.current.scrollTo({ left: el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2 });
  }, [tab]);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label="Markets"
      className="kairo-rise relative -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-1 sm:px-1 [&::-webkit-scrollbar]:hidden"
    >
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <button
            key={t.key}
            id={tabId(t.key)}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={PANEL_ID}
            tabIndex={on ? 0 : -1}
            onClick={() => {
              if (!on) openTab(t.key);
            }}
            onKeyDown={(e) => {
              const to = tabForKey(e.key, t.key);
              if (!to) return;
              e.preventDefault();
              openTab(to);
              document.getElementById(tabId(to))?.focus();
            }}
            className={cn(
              "h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-[14px] font-semibold tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:px-5 lg:text-[15px]",
              on ? "border-up bg-up" : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
            style={on ? { color: INK } : undefined}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
