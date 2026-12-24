"use client";

import Link from "next/link";
import * as React from "react";

import { homeTurns, TURN_MS } from "@/lib/big-markets";
import { sideOdds, liquidityOf } from "@/lib/event-odds";
import { shortDay, shortTitle } from "@/lib/event-title";
import { artOf, phaseOf, placesOf, sourceName, usesTestPrices } from "@/lib/events";
import { eventHref, previewHref } from "@/lib/market-links";
import { HOME_FIRST, HOME_LAST } from "@/lib/market-list";
import { isPrice, kindOf, type Versus } from "@/lib/previews";
import { usePreviews } from "@/lib/use-previews";
import { cn } from "@/lib/utils";
import { EVENT_CONTRACT } from "@/onchain";

import { Picture } from "./picture";
import { useSite } from "./site-data";

type Card = { key: string; topic: string; kind: string; local: boolean; price?: boolean; href: string; art: string | null; versus: Versus | null; type: string; question: string; settled: string; state: string };

/** The two cards at the top of the home page: any Real World or Local market. Where they are not open yet, their previews. */
export const BigMarket = () => (EVENT_CONTRACT ? <OpenMarkets /> : <PreviewMarkets />);

function PreviewMarkets() {
  const { previews } = usePreviews();
  const cards = previews?.map((p): Card => ({
    key: p.key,
    topic: p.topic,
    kind: kindOf(p),
    local: p.where === "local",
    price: isPrice(p),
    href: previewHref(p.key),
    art: p.art,
    versus: p.versus,
    type: p.where === "local" ? `Local · ${p.country}` : `Real World · ${p.topic}`,
    question: p.title(shortDay(p.resultTime)),
    settled: p.short,
    state: "Opening soon",
  }));
  return <Turns cards={cards ?? null} />;
}

function OpenMarkets() {
  const { events, eventsFailed, now } = useSite();
  if (!events || now === null) return <Turns cards={null} failed={eventsFailed} />;
  const open = events.filter((e) => phaseOf(e.status, e.lockTime, now) === "open").sort((a, b) => a.lockTime - b.lockTime);
  const cards = open.map((e): Card => {
    const { country } = placesOf(e, EVENT_CONTRACT);
    const odds = sideOdds(liquidityOf(e.liquidity), e.yes);
    return {
      key: `event-${e.id}`,
      topic: e.topic,
      kind: e.topic,
      local: country !== null,
      href: eventHref(e.id),
      art: artOf(e, country),
      versus: null,
      type: country ? `Local · ${country}` : `Real World · ${e.topic}`,
      question: shortTitle(e),
      settled: e.byFeed ? (usesTestPrices(e) ? "Settled by a test price" : "Settled by Chainlink") : `Result from ${sourceName(e.source)}`,
      state: `YES ${odds.yes.split(" ")[0]} · NO ${odds.no.split(" ")[0]}`,
    };
  });
  return <Turns cards={cards} />;
}

/** Does the browser match this media query? `server`: the answer before the page runs in a browser. */
function useMedia(query: string, server: boolean) {
  const subscribe = React.useCallback((onChange: () => void) => {
    const q = window.matchMedia(query);
    q.addEventListener("change", onChange);
    return () => q.removeEventListener("change", onChange);
  }, [query]);
  return React.useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => server);
}

/**
 * From 768 px two cards that change together, under that one card at a time. The box has one fixed height, also while loading, so
 * nothing under it ever moves. It changes by itself every 6 seconds, but not while someone points at it, touches it or uses the
 * keyboard in it, and never for people who ask for less motion.
 */
function Turns({ cards, failed = false }: { cards: Card[] | null; failed?: boolean }) {
  const [turn, setTurn] = React.useState(0);
  const [pointed, setPointed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const lessMotion = useMedia("(prefers-reduced-motion: reduce)", true);
  const wide = useMedia("(min-width: 768px)", true);
  const pairs = homeTurns(cards ?? [], HOME_FIRST, HOME_LAST);
  const turns = wide ? pairs : pairs.flat().map((c) => [c]); // on a phone the same order, one at a time
  const count = turns.length;
  const stopped = pointed || focused || lessMotion || count < 2;
  const at = count ? turn % count : 0;

  React.useEffect(() => {
    if (stopped) return;
    const t = window.setTimeout(() => setTurn((at + 1) % count), TURN_MS);
    return () => window.clearTimeout(t);
  }, [stopped, at, count]);

  const shown = turns[at] ?? [];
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
      className="flex h-[196px] flex-col gap-2 md:h-[208px]"
    >
      {shown.length ? (
        <div aria-live={stopped ? "polite" : "off"} className={cn("grid min-h-0 flex-1 grid-cols-1 gap-2 lg:gap-3", shown.length > 1 && "md:grid-cols-2")}>
          {shown.map((c, i) => (
            <BigCard key={wide ? i : 0} card={c} />
          ))}
        </div>
      ) : (
        <p role="status" className="grid min-h-0 flex-1 place-items-center rounded-[26px] border border-border bg-card px-5 text-center text-[14px] text-muted-foreground">
          {cards ? "No Real World or Local market is open right now." : failed ? "Could not read the markets from Arc. Trying again." : "Loading"}
        </p>
      )}
      <div className="flex h-9 shrink-0 items-center justify-end gap-2">
        {count > 1 ? (
          <>
            <button type="button" aria-label="Previous markets" onClick={() => step(-1)} className={arrow}>
              <span aria-hidden>←</span>
            </button>
            <span data-testid="big-market-count" className="min-w-[52px] text-center text-[12px] tabular-nums text-muted-foreground">
              {at + 1} of {count}
            </span>
            <button type="button" aria-label="Next markets" onClick={() => step(1)} className={arrow}>
              <span aria-hidden>→</span>
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}

function BigCard({ card }: { card: Card }) {
  return (
    <div className="relative flex min-w-0 overflow-hidden rounded-[26px] border border-border bg-card transition-colors hover:border-foreground/40">
      {/* a narrow picture up to a laptop, with two names above each other; a wide one from there */}
      <Picture key={`${card.key} narrow`} art={card.art} versus={card.versus} small className="h-full w-[92px] rounded-none lg:hidden" />
      <Picture key={card.key} art={card.art} versus={card.versus} className="hidden h-full w-[38%] rounded-none lg:flex" />
      <div className="flex min-w-0 flex-1 flex-col px-4 py-3.5 md:px-3.5 lg:px-5 lg:py-4">
        <p className="truncate text-[12px] font-medium text-muted-foreground">{card.type}</p>
        {/* the link covers the whole card */}
        <Link
          href={card.href}
          data-testid="big-market-link"
          className="mt-1 line-clamp-2 text-[16px] font-semibold leading-tight tracking-[-0.02em] outline-none after:absolute after:inset-0 after:rounded-[26px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring lg:text-[20px]"
        >
          {card.question}
        </Link>
        <p className="mt-1 truncate text-[12px] text-muted-foreground lg:text-[13px]">{card.settled}</p>
        <p className="mt-auto truncate text-[13px] font-semibold leading-none text-up lg:text-[14px]">{card.state}</p>
      </div>
    </div>
  );
}
