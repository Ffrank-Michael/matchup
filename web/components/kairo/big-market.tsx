"use client";

import Link from "next/link";
import * as React from "react";

import { firstSentence, takeTurns, TURN_MS } from "@/lib/big-markets";
import { sideOdds, liquidityOf } from "@/lib/event-odds";
import { shortDay, shortTitle } from "@/lib/event-title";
import { artOf, phaseOf, placesOf, whoDecides } from "@/lib/events";
import { eventHref, previewHref, tabLabel } from "@/lib/market-links";
import { usePreviews } from "@/lib/use-previews";
import { EVENT_CONTRACT } from "@/onchain";

import { Picture } from "./picture";
import { useSite } from "./site-data";

type Big = { key: string; group: string; href: string; art: string; type: string; question: string; settled: string; state: string };
const typeText = (tab: "real-world" | "local", country: string | null) => (tab === "local" && country ? `${tabLabel(tab)} · ${country}` : tabLabel(tab));

/** The big market of the home page: Real World and Local markets, one at a time. Where they are not open yet, their previews. */
export const BigMarket = () => (EVENT_CONTRACT ? <OpenMarkets /> : <PreviewMarkets />);

function PreviewMarkets() {
  const { previews } = usePreviews();
  const of = (where: "real-world" | "local") =>
    (previews ?? []).filter((p) => p.where === where).map((p): Big => ({
      key: p.key,
      group: where === "local" ? p.country! : p.topic,
      href: previewHref(p.key),
      art: p.art,
      type: typeText(where, p.country),
      question: p.title(shortDay(p.resultTime)),
      settled: firstSentence(p.settled),
      state: "Opening soon",
    }));
  return <Turns items={previews && takeTurns(of("real-world"), of("local"))} />;
}

function OpenMarkets() {
  const { events, eventsFailed, now } = useSite();
  if (!events || now === null) return <Turns items={null} failed={eventsFailed} />;
  const of = (where: "real-world" | "local") =>
    events
      .filter((e) => phaseOf(e.status, e.lockTime, now) === "open")
      .sort((a, b) => a.lockTime - b.lockTime)
      .flatMap((e): Big[] => {
        const { world, country } = placesOf(e, EVENT_CONTRACT);
        if (where === "local" ? country === null : !world) return [];
        const odds = sideOdds(liquidityOf(e.liquidity), e.yes);
        return [{
          key: `event-${e.id}`,
          group: where === "local" ? country! : e.topic,
          href: eventHref(e.id),
          art: artOf(e, country),
          type: typeText(where, country),
          question: shortTitle(e),
          settled: whoDecides(e),
          state: `YES ${odds.yes.split(" ")[0]} · NO ${odds.no.split(" ")[0]}`,
        }];
      });
  return <Turns items={takeTurns(of("real-world"), of("local"))} />;
}

const LESS = "(prefers-reduced-motion: reduce)";
const useLessMotion = () =>
  React.useSyncExternalStore(
    (onChange) => {
      const q = window.matchMedia(LESS);
      q.addEventListener("change", onChange);
      return () => q.removeEventListener("change", onChange);
    },
    () => window.matchMedia(LESS).matches,
    () => true,
  );

/**
 * The box has one fixed height, also while loading, so nothing under it ever moves. It changes by itself every 6 seconds, but not
 * while someone points at it, touches it or uses the keyboard in it, and never for people who ask for less motion.
 */
function Turns({ items, failed = false }: { items: Big[] | null; failed?: boolean }) {
  const [turn, setTurn] = React.useState(0);
  const [pointed, setPointed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const lessMotion = useLessMotion();
  const count = items?.length ?? 0;
  const stopped = pointed || focused || lessMotion || count < 2;
  const at = count ? turn % count : 0;

  React.useEffect(() => {
    if (stopped) return;
    const t = window.setTimeout(() => setTurn((at + 1) % count), TURN_MS);
    return () => window.clearTimeout(t);
  }, [stopped, at, count]);

  const item = items?.[at];
  const step = (by: number) => setTurn((at + by + count) % count);
  const arrow =
    "grid size-9 place-items-center rounded-full border border-border bg-card text-[15px] leading-none transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <section
      data-testid="big-market"
      aria-roledescription="carousel"
      aria-label="Real World and Local markets"
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      onPointerCancel={() => setPointed(false)}
      onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      className="relative h-[248px] overflow-hidden rounded-[26px] border border-border bg-card transition-colors hover:border-foreground/40 sm:h-[208px]"
    >
      {item ? (
        <div
          aria-live={stopped ? "polite" : "off"}
          className="grid h-full grid-cols-[72px_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-3.5 p-4 pb-[60px] sm:grid-cols-[minmax(0,38%)_minmax(0,1fr)] sm:gap-x-6 sm:p-0 sm:pb-[56px]"
        >
          <Picture key={item.art} arts={[item.art]} className="size-[72px] sm:absolute sm:inset-y-0 sm:left-0 sm:h-full sm:w-[38%] sm:rounded-none" />
          <div className="min-w-0 sm:col-start-2 sm:pr-6 sm:pt-5">
            <p className="truncate text-[12px] font-medium text-muted-foreground">{item.type}</p>
            {/* the link covers the whole box; the arrows lie on top of it */}
            <Link
              href={item.href}
              data-testid="big-market-link"
              className="mt-1 line-clamp-3 text-[18px] font-semibold leading-tight tracking-[-0.02em] outline-none after:absolute after:inset-0 after:rounded-[26px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring sm:line-clamp-2 sm:text-[24px]"
            >
              {item.question}
            </Link>
          </div>
          <p className="col-span-2 mt-3 line-clamp-4 self-start text-[13px] leading-snug text-muted-foreground sm:col-span-1 sm:col-start-2 sm:mt-2 sm:line-clamp-2 sm:pr-6 sm:text-[14px]">
            {item.settled}
          </p>
          <p className="absolute bottom-[25px] left-4 text-[14px] font-semibold leading-none text-up sm:left-[calc(38%+1.5rem)]">{item.state}</p>
        </div>
      ) : (
        <p role="status" className="grid h-full place-items-center px-5 text-center text-[14px] text-muted-foreground">
          {items ? "No Real World or Local market is open right now." : failed ? "Could not read the markets from Arc. Trying again." : "Loading"}
        </p>
      )}
      {count > 1 ? (
        <div className="absolute bottom-3.5 right-4 z-10 flex items-center gap-2">
          <button type="button" aria-label="Previous market" onClick={() => step(-1)} className={arrow}>
            <span aria-hidden>←</span>
          </button>
          <span className="min-w-[44px] text-center text-[12px] tabular-nums text-muted-foreground">
            {at + 1} of {count}
          </span>
          <button type="button" aria-label="Next market" onClick={() => step(1)} className={arrow}>
            <span aria-hidden>→</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
