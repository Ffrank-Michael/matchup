"use client";

import Link from "next/link";

import { timeLeft, timeLeftWords } from "@/lib/time-left";
import { artOf, countryOf, localDate, PHASE_TEXT, phaseOf, placesOf, safeLink, sourceName, usesTestPrices, whoDecides } from "@/lib/events";
import { shortTitle } from "@/lib/event-title";
import { sideFromSearch } from "@/lib/market-links";
import { formatUsd } from "@/lib/markets";
import { useSearch } from "@/lib/use-search";
import { EVENT_CONTRACT } from "@/onchain";

import { EventCall } from "./event-call";
import { BigTime, MarketLayout } from "./market-layout";
import { ListNote } from "./list";
import { PastEvents } from "./past-events";
import { Picture } from "./picture";
import { RulesTile } from "./rules-tile";
import { SettledTile } from "./settled-tile";
import { useSite } from "./site-data";
import { Tile } from "./tile";

export const COIN_OF_ART: Readonly<Record<string, "BTC" | "ETH" | "SOL">> = { bitcoin: "BTC", ethereum: "ETH", solana: "SOL" };

/** The page of a Real World or Local market. */
export function EventPage({ id }: { id: number }) {
  const { events, eventsFailed, eventPositions, now, priceOf } = useSite();
  const search = useSearch();
  if (!events || now === null) return <main><ListNote>{eventsFailed ? "Could not read this market from Arc. Trying again." : "Loading"}</ListNote></main>;
  const e = events[id];
  if (!e) {
    return (
      <main>
        <ListNote>
          There is no market with this address. <Link href="/" className="font-semibold text-foreground underline underline-offset-2">See all markets</Link>
        </ListNote>
      </main>
    );
  }
  const country = countryOf(e, EVENT_CONTRACT);
  const place = placesOf(e, EVENT_CONTRACT);
  const art = artOf(e, country);
  const coin = COIN_OF_ART[art];
  const price = coin ? priceOf(coin) : null;
  const phase = phaseOf(e.status, e.lockTime, now);
  const source = safeLink(e.source);
  return (
    <MarketLayout
      type={place.world || !country ? "real-world" : "local"}
      art={art}
      tags={[e.topic, country, usesTestPrices(e) ? "Test prices" : null].filter((t): t is string => t !== null)}
      question={shortTitle(e)}
      time={
        <>
          {phase === "open" ? <BigTime label="Calls close in" value={timeLeft(e.lockTime - now)} spoken={timeLeftWords(e.lockTime - now)} /> : <span className="font-semibold text-foreground">{PHASE_TEXT[phase]}</span>}
          {phase === "open" || phase === "waiting" ? <span>Result {localDate(e.resultTime)}</span> : null}
        </>
      }
      panel={<EventCall event={e} startSide={sideFromSearch(search, ["YES", "NO"] as const)} position={eventPositions?.find((p) => p.id === e.id) ?? null} nowSec={now} />}
    >
      <BigPicture art={art} price={price === null ? null : `Live price ${formatUsd(price)}`} />
      <Tile title="The agents" index={2}>
        <p className="text-[14px] leading-relaxed text-muted-foreground">Our four agents only call coin rounds for now, so none of them has a pick here.</p>
      </Tile>
      <SettledTile
        sources={e.byFeed || !source ? [] : [{ name: sourceName(e.source), url: source }]}
        decides={e.byFeed ? whoDecides(e) : null}
        testPrice={usesTestPrices(e)}
        resultTime={e.resultTime}
        deadline={e.deadline}
      />
      <RulesTile
        lines={["One side per wallet. A call is final.", "If the market is cancelled before calls close, everyone gets their money back."]}
        exact={
          <>
            <p className="font-semibold text-foreground">{e.question}</p>
            <p className="whitespace-pre-line">{e.rules}</p>
            {source ? (
              <a href={source} target="_blank" rel="noreferrer" className="self-start underline underline-offset-2">
                Source: {sourceName(e.source)}
              </a>
            ) : null}
          </>
        }
        link={{ href: "/market-rules", label: "Full rules" }}
      />
      <Tile title="Past results" index={4}>
        <PastEvents events={events.filter((x) => x.id !== e.id && placesOf(x, EVENT_CONTRACT).world === place.world && (placesOf(x, EVENT_CONTRACT).world || placesOf(x, EVENT_CONTRACT).country !== null))} nowSec={now} />
      </Tile>
    </MarketLayout>
  );
}

/** The wide picture in the place of a chart, with the live price of the coin it is about. */
export function BigPicture({ art, price }: { art: string; price: string | null }) {
  return (
    <div className="relative">
      <Picture art={art} className="h-[150px] w-full rounded-[26px] border border-border sm:h-[230px]" />
      {price ? <p className="absolute bottom-3 left-3 rounded-full bg-background/85 px-3.5 py-1.5 font-mono text-[14px] font-semibold tabular-nums">{price}</p> : null}
    </div>
  );
}
