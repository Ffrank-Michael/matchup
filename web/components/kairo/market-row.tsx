import Link from "next/link";

import { artOf, countryOf, PHASE_TEXT, phaseOf, usesTestPrices } from "@/lib/events";
import { liquidityOf, sideOdds } from "@/lib/event-odds";
import { shortTitle } from "@/lib/event-title";
import { eventHref } from "@/lib/market-links";
import { timeLeft, timeLeftWords } from "@/lib/time-left";
import { cn } from "@/lib/utils";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { Picture } from "./picture";

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A Real World or Local market in a list. The two sides open its page with that side picked; nothing is called here. */
export function MarketRow({ event: e, nowSec }: { event: EventRow; nowSec: number }) {
  const country = countryOf(e, EVENT_CONTRACT);
  const phase = phaseOf(e.status, e.lockTime, nowSec);
  const open = phase === "open";
  const odds = sideOdds(liquidityOf(e.liquidity), e.yes);
  const left = e.lockTime - nowSec;
  return (
    <li data-testid={`row-event-${e.id}`} className="grid grid-cols-[52px_1fr_auto] items-center gap-x-3 gap-y-3 p-3.5 sm:grid-cols-[60px_1fr_auto_minmax(280px,320px)] sm:gap-x-4 sm:p-4">
      <Picture arts={[artOf(e, country)]} className="size-[52px] sm:size-[60px]" />
      <div className="min-w-0">
        <Link href={eventHref(e.id)} className={cn("rounded-md text-[15px] font-semibold leading-snug tracking-[-0.01em] hover:underline hover:underline-offset-4 sm:text-[16px]", ring)}>
          {shortTitle(e)}
        </Link>
        <p className="mt-0.5 text-[12px] text-muted-foreground">{[e.topic, country, usesTestPrices(e) ? "Test prices" : null].filter(Boolean).join(" · ")}</p>
      </div>
      {open ? (
        <>
          <p className="text-right font-mono text-[14px] font-semibold tabular-nums sm:text-[15px]">
            <span aria-hidden>{timeLeft(left)}</span>
            <span className="sr-only">Closes in {timeLeftWords(left)}</span>
          </p>
          <div className="col-span-3 grid grid-cols-2 gap-2 sm:col-span-1">
            {(["YES", "NO"] as const).map((s) => (
              <Link
                key={s}
                href={eventHref(e.id, s)}
                className={cn("flex min-h-11 flex-col items-center justify-center rounded-2xl border px-2 py-1.5 text-center transition-colors", ring, s === "YES" ? "border-up/45 bg-up/10 hover:bg-up/20" : "border-down/45 bg-down/10 hover:bg-down/20")}
              >
                <span className={cn("text-[14px] font-bold leading-tight", s === "YES" ? "text-up" : "text-down")}>{s}</span>
                <span className="text-[11px] leading-tight tabular-nums text-foreground/85">{s === "YES" ? odds.yes : odds.no}</span>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <p className="col-span-3 text-[13px] font-semibold text-muted-foreground sm:col-span-2 sm:text-right">{PHASE_TEXT[phase]}</p>
      )}
    </li>
  );
}
