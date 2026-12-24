import Link from "next/link";
import type * as React from "react";

import { LIVE_PRICE_SHORT } from "@/lib/price-rule";

import { FeedNote } from "./feed-note";

const link = "underline underline-offset-2 hover:text-foreground";

/**
 * The frame of the home page and every market page: the logo, "How it works" and the footer. `wallet` is the part on the
 * right (the wallet button). The preview pages leave it out, so nothing on them can ask a wallet for anything.
 */
export function SiteFrame({ wallet, children }: { wallet?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-4 sm:px-8 sm:py-8">
      <header className="kairo-rise relative z-20 mb-7 flex flex-nowrap items-center justify-between gap-3 lg:mb-9">
        <Link
          href="/"
          aria-label="Matchup, home"
          className="flex items-center rounded-md outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring" // the ring only for keyboard focus; no grey box on a phone tap
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/matchup-logo.svg" alt="Matchup" width={154} height={40} className="h-10 w-auto max-w-none sm:h-12" />
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/how-it-works"
            className={`px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${wallet ? "hidden sm:block" : ""}`}
          >
            How it works
          </Link>
          {wallet}
        </div>
      </header>

      {children}

      <footer className="mt-4 px-1 text-[11px] text-muted-foreground">
        {LIVE_PRICE_SHORT}{" "}
        <Link href="/how-it-works" className={link}>
          How it works
        </Link>
        . <FeedNote />
        Charts by{" "}
        <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noreferrer" className={link}>
          TradingView Lightweight Charts™
        </a>
        .
        <span className="mt-1 block">Beta experiment with small limits. Check your local rules. Not for use where prohibited.</span>
        <span className="mt-1 block">
          <Link href="/privacy" className={link}>
            Privacy
          </Link>
          {" · "}
          <Link href="/terms" className={link}>
            Terms
          </Link>
        </span>
      </footer>
    </div>
  );
}
