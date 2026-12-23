"use client";

import Link from "next/link";
import * as React from "react";

import { cn } from "@/lib/utils";

export type TickerItem = { key: string; name: string; value: string; href: string; tone?: "up" | "down" };

const RESUME_MS = 4_000; // after a finger is lifted

/**
 * The thin moving strip at the top of the home page: live prices and odds. Every item is a link to that market, never a button that
 * makes a call. It stops while a finger, the mouse or the keyboard is on it, and does not move at all for people who ask for less
 * motion (they can scroll it sideways). The strip is drawn twice so it can loop without a jump; the second copy is hidden from the
 * keyboard and from screen readers, and each copy is at least as wide as the screen, so an item is never seen twice at once.
 */
export function Ticker({ items }: { items: readonly TickerItem[] }) {
  const [touched, setTouched] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  const box = React.useRef<HTMLDivElement>(null);

  const copy = (second: boolean) => (
    <ul aria-hidden={second || undefined} className={cn("kairo-ticker-copy flex min-w-full shrink-0 items-center justify-around", second && "motion-reduce:hidden")}>
      {items.map((i) => (
        <li key={i.key} className="shrink-0">
          <Link
            href={i.href}
            tabIndex={second ? -1 : undefined}
            className="flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="font-semibold">{i.name}</span>
            <span className={cn("font-mono tabular-nums", i.tone === "up" ? "text-up" : i.tone === "down" ? "text-down" : "text-muted-foreground")}>{i.value}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <nav aria-label="Live prices and odds" data-testid="ticker" className="h-[42px] overflow-hidden rounded-full border border-border bg-card">
      {items.length ? (
        <div
          ref={box}
          data-touched={touched || undefined}
          onTouchStart={() => {
            window.clearTimeout(timer.current);
            setTouched(true);
          }}
          onTouchEnd={() => {
            timer.current = window.setTimeout(() => setTouched(false), RESUME_MS);
          }}
          onBlur={() => {
            if (box.current) box.current.scrollLeft = 0; // the browser scrolls a focused link into view; put the strip back
          }}
          className="kairo-ticker flex overflow-x-hidden motion-reduce:overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {copy(false)}
          {copy(true)}
        </div>
      ) : (
        <p role="status" className="grid h-10 place-items-center text-[13px] text-muted-foreground">Loading</p>
      )}
    </nav>
  );
}
