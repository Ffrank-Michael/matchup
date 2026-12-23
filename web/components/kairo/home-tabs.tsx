"use client";

import { useSearchParams } from "next/navigation";
import * as React from "react";

import { tabForKey, tabFromSearch, tabUrl, type Tab, type TabKey } from "@/lib/home-tabs";
import { cn } from "@/lib/utils";

import { INK } from "./tile";

const CHANGED = "matchup:tab";
function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange); // back and forward
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The open tab, kept in the address. The server draws the first tab; the browser then opens the one in the address. */
export function useHomeTab(tabs: readonly Tab[], ratioMarketIds: readonly number[]): [TabKey, (key: TabKey) => void] {
  const search = React.useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const tab = tabFromSearch(search, tabs, ratioMarketIds);
  const go = React.useCallback((key: TabKey) => {
    if (new URLSearchParams(window.location.search).get("tab") === key) return;
    window.history.pushState(null, "", tabUrl(key)); // no reload; Next.js keeps its router in step with this
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return [tab, go];
}

function Sync() {
  const search = useSearchParams().toString();
  React.useEffect(() => {
    window.dispatchEvent(new Event(CHANGED));
  }, [search]);
  return null;
}
/** Tells the tabs when a link inside the site (the logo) changed the address. */
export const TabSync = () => (
  <React.Suspense fallback={null}>
    <Sync />
  </React.Suspense>
);

export const tabId = (key: TabKey) => `tab-${key}`;
export const PANEL_ID = "market-panel";

/** The tabs: one row that scrolls sideways on a phone. Arrow keys, Home and End move between them. */
export function HomeTabs({ tabs, tab, onTab }: { tabs: readonly Tab[]; tab: TabKey; onTab: (key: TabKey) => void }) {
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
      className="kairo-rise relative -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:px-1 lg:mb-7 [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => {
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
            onClick={() => onTab(t.key)}
            onKeyDown={(e) => {
              const to = tabForKey(e.key, t.key, tabs);
              if (!to) return;
              e.preventDefault();
              onTab(to);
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
