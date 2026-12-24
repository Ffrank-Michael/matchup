"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { marketHref, tabFromSearch } from "@/lib/market-links";
import { COINS, MARKETS, type Market, type MarketKey } from "@/lib/markets";
import { hourPoints, lastPrice, usePriceFeed, type FeedState, type Point } from "@/lib/price-feed";
import { useNowSeconds } from "@/lib/use-now";
import {
  useAllRounds, useEventPositions, useEvents, useMarkets, useMyOlderRounds, useMyPositions,
  type Market as ChainMarket, type EventPosition, type EventRow, type MyPosition, type Round,
} from "@/onchain";
import { usePlayer } from "@/onchain/usePlayer";

import { LivePill } from "./live-pill";
import { RoundCardProvider } from "./round-card";
import { WatchSheet, type Watch } from "./watch-sheet";

/**
 * Everything the home page and the market pages share, read once and kept while the visitor moves between them: prices (Bitfinex), rounds, events and
 * this wallet's calls (the contracts). null always means "not read yet".
 */
type SiteData = {
  now: number | null;
  nowMs: number | null;
  feed: FeedState;
  feedFailed: boolean;
  priceOf: (key: MarketKey) => number | null;
  pointsOf: (key: MarketKey) => Point[] | null;
  chainOf: (marketId: number) => ChainMarket | null;
  roundsByMarket: Record<number, Round[]> | null;
  /** The round of a market that takes calls now */
  openRoundOf: (marketId: number) => Round | null;
  /** roundsByMarket plus this wallet's older rounds that still hold its money */
  myRounds: Record<number, Round[]> | null;
  positions: MyPosition[] | null;
  events: EventRow[] | null;
  eventsFailed: boolean;
  eventPositions: EventPosition[] | null;
  me: `0x${string}` | undefined;
  /** "Call the next round" in that sheet: the market the call panel should show. n goes up every time. */
  next: { market: Market; n: number } | null;
  /** Opens the sheet that follows one round */
  openWatch: (marketId: number, roundIndex: number) => void;
};
const Context = React.createContext<SiteData | null>(null);

export function useSite(): SiteData {
  const data = React.useContext(Context);
  if (!data) throw new Error("useSite needs <SiteDataProvider>");
  return data;
}

export function SiteDataProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const feed = usePriceFeed();
  const now = useNowSeconds();
  const nowMs = now === null ? null : now * 1000;
  const { address: me } = usePlayer();
  const { events, failed: eventsFailed } = useEvents();
  const eventPositions = useEventPositions(events?.length ?? 0);
  const { markets } = useMarkets();
  const { roundsByMarket } = useAllRounds(markets);
  // The wallet's own calls also reach older rounds, so a refund or a win that is still waiting stays claimable after the first hour.
  const olderRounds = useMyOlderRounds(markets, roundsByMarket);
  const myRounds = React.useMemo(() => {
    if (!roundsByMarket) return null;
    const all: Record<number, Round[]> = {};
    for (const id of Object.keys(roundsByMarket)) all[Number(id)] = [...roundsByMarket[Number(id)], ...(olderRounds?.[Number(id)] ?? [])];
    return all;
  }, [roundsByMarket, olderRounds]);
  const { positions } = useMyPositions(markets, myRounds ?? {});

  // the round open in the watch sheet (after a call, or when a call is tapped in a list)
  const [watch, setWatch] = React.useState<Watch | null>(null);
  const openWatch = React.useCallback((marketId: number, roundIndex: number) => setWatch({ marketId, roundIndex }), []);
  const closeWatch = React.useCallback(() => setWatch(null), []);

  // the call panel for the next round of a market: here when this tab has it, else on the tab that does
  const [next, setNext] = React.useState<SiteData["next"]>(null);
  const callNext = (market: Market) => {
    const home = tabFromSearch(marketHref(market), MARKETS);
    const tab = window.location.pathname === "/" ? tabFromSearch(window.location.search, MARKETS) : null;
    if (tab !== "up-or-down" && tab !== home) return router.push(marketHref(market));
    setNext((was) => ({ market, n: (was?.n ?? 0) + 1 }));
    document.getElementById("your-call")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const chainOf = (id: number) => markets?.find((c) => c.id === id) ?? null;
  const value: SiteData = {
    now, nowMs, feed, me, events, eventsFailed, eventPositions, roundsByMarket, myRounds, positions, next, openWatch, chainOf,
    feedFailed: feed.status === "reconnecting" && COINS.every((c) => feed.candles[c.key] === null),
    priceOf: (key) => lastPrice(feed.candles[key]),
    pointsOf: (key) => (nowMs === null ? null : hourPoints(feed.candles[key], nowMs)),
    openRoundOf: (id) => {
      const c = chainOf(id);
      return c ? (roundsByMarket?.[id]?.find((r) => r.roundIndex === c.nextRound) ?? null) : null;
    },
  };

  return (
    <Context.Provider value={value}>
      <RoundCardProvider roundsByMarket={roundsByMarket} nowSec={now} me={me}>
        {children}
        <WatchSheet
          watch={watch}
          onClose={closeWatch}
          roundsByMarket={myRounds}
          positions={positions}
          candlesFor={(m) => feed.candles[m.key]}
          nowSec={now}
          me={me}
          onNext={callNext}
        />
        <LivePill positions={positions} roundsByMarket={roundsByMarket} nowSec={now} hidden={watch !== null} onWatch={openWatch} />
      </RoundCardProvider>
    </Context.Provider>
  );
}
