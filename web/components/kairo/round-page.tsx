"use client";

import Link from "next/link";
import * as React from "react";

import { AGENTS, type AgentKey } from "@/lib/agents";
import { rememberBacked } from "@/lib/backed";
import { startsDiffer, START_DIFFERS } from "@/lib/chain-start";
import { timeLeftWords } from "@/lib/closing-soon";
import { localClock, pickWords, RATIO_TIE_LINE, ratioSidesLine, roundWindow } from "@/lib/coin-vs-coin";
import { marketHref, sideFromSearch } from "@/lib/market-links";
import { roundQuestion } from "@/lib/market-titles";
import { formatCountdown, frameWords, FRAMES_OF, marketFor, MARKETS, matchupOf, secondsToNextLock } from "@/lib/markets";
import { END_RULE, START_RULE, TOO_FEW_RULE } from "@/lib/price-rule";
import { readRound, sharedNote } from "@/lib/share-link";
import { useMarketAgents } from "@/lib/use-market-agents";
import { useSearch } from "@/lib/use-search";
import { useStartPrice } from "@/lib/use-start-price";
import { cn } from "@/lib/utils";
import { useChainStart } from "@/onchain/useChainStart";

import { AgentLeaderboard } from "./agent-leaderboard";
import { FaceOff } from "./face-off";
import { LiveCalls } from "./live-calls";
import { BigTime, MarketLayout } from "./market-layout";
import { coinArts } from "./picture";
import { PriceChart } from "./price-chart";
import { RoundCall, sideNames, type Side } from "./round-call";
import { RulesTile } from "./rules-tile";
import { useSite } from "./site-data";
import { Tile } from "./tile";

/** The page of an Up or Down or a Coin vs Coin market. */
export function RoundPage({ marketId }: { marketId: number }) {
  const site = useSite();
  const { now, feed } = site;
  const search = useSearch();
  const market = MARKETS.find((m) => m.id === marketId)!;
  const names = sideNames(market);
  const pair = matchupOf(market.key);
  const chain = site.chainOf(market.id);
  const openRound = chain?.nextRound ?? null;
  const round = site.openRoundOf(market.id);

  const [pickedSide, setSide] = React.useState<Side | null>(null);
  const [backing, setBacking] = React.useState<AgentKey | null>(null);
  const { agents, loading } = useMarketAgents(market, openRound, site.roundsByMarket);
  // Tapping "Back this agent": remember it, and on a phone (one column) bring the call panel into view.
  const backAgent = (key: AgentKey | null) => {
    setBacking(key);
    if (key !== null && window.matchMedia("(max-width: 1023px)").matches) document.getElementById("your-call")?.scrollIntoView({ block: "start" });
  };

  // The start price that counts is the first relay update at or after the lock (P2-05): read from the chain as soon as it is
  // there. The contract also records it when it settles the round. The site's own Bitfinex lookup is only a cross-check.
  const running = chain ? site.roundsByMarket?.[market.id]?.find((x) => x.roundIndex === chain.nextRound - 1) : undefined;
  const settledStart = running && running.startPrice !== null ? running.startPrice / 10 ** market.decimals : null; // 8 decimals for a coin, 18 for coin vs coin
  const bitfinexStart = useStartPrice(market.key, running?.lockTimeSec ?? null, now, settledStart);
  const chainStart = useChainStart(market.feed, running?.lockTimeSec ?? null, now);

  const left = now === null ? null : secondsToNextLock(now, market.lockOffset, market.roundSeconds);
  const frames = FRAMES_OF[market.key];
  const agent = AGENTS.find((a) => a.key === backing) ?? null;

  return (
    <MarketLayout
      type={pair ? "coin-vs-coin" : "up-or-down"}
      arts={coinArts(market)}
      question={roundQuestion(market)}
      time={
        <>
          <BigTime label="Calls close in" value={left === null ? "--:--" : formatCountdown(left)} spoken={left === null ? "Loading" : timeLeftWords(left)} />
          {/* only in the browser: the server knows neither the round nor the visitor's time zone */}
          {now !== null && openRound !== null ? <span>Result at {localClock(roundWindow(market, openRound).end)}</span> : null}
        </>
      }
      extra={
        frames.length > 1 ? (
          <nav aria-label="Round length">
            <ul className="flex flex-wrap gap-2">
              {frames.map((f) => (
                <li key={f}>
                  <Link
                    href={marketHref(marketFor(market.key, f))}
                    aria-current={f === market.roundSeconds ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      f === market.roundSeconds ? "border-up bg-up/15 text-up" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {frameWords(f)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null
      }
      panel={
        <RoundCall
          market={market}
          side={pickedSide ?? sideFromSearch(search, ["UP", "DOWN"] as const)}
          onSide={setSide}
          backing={agent}
          backingCall={backing ? (agents[backing]?.call ?? null) : null}
          onClearBacking={() => setBacking(null)}
          chain={chain ? { nextRound: chain.nextRound, minStake: chain.minStake, paused: chain.paused, upTotal: round?.upTotal ?? 0n, downTotal: round?.downTotal ?? 0n } : null}
          onCalled={(id, roundIndex) => {
            // a backed call: remember whom it copied (for the little avatar in the list of calls and the receipt), then the chip is done
            if (backing && site.me) rememberBacked(site.me, id, roundIndex, backing);
            if (backing) setBacking(null);
            site.openWatch(id, roundIndex);
          }}
          sharedNote={sharedNote(readRound(search), openRound, `${names.UP} or ${names.DOWN}`)}
        />
      }
    >
      <Tile title={pair ? "The last hour" : "Live price"} index={1}>
        {pair ? <FaceOff a={pair.a} b={pair.b} pointsA={site.pointsOf(pair.a)} pointsB={site.pointsOf(pair.b)} feedFailed={site.feedFailed} /> : null}
        <PriceChart
          className={pair ? "mt-5" : undefined}
          market={market}
          price={site.priceOf(market.key)}
          points={site.pointsOf(market.key)}
          candles={feed.candles[market.key]}
          nowMs={site.nowMs}
          feedFailed={site.feedFailed}
          startPrice={settledStart ?? chainStart}
          startNote={startsDiffer(chainStart, bitfinexStart) ? START_DIFFERS : null}
        />
      </Tile>
      <AgentLeaderboard backing={backing} onBack={backAgent} live={agents} loading={loading} pickWords={pickWords(market)} index={2} />
      <RulesTile
        lines={
          pair
            ? [ratioSidesLine(pair.a, pair.b), RATIO_TIE_LINE, "One side per round. If nobody is on the other side, you get your money back."]
            : ["End price higher than the start price: UP wins. Lower: DOWN wins. The same: money back.", "The round starts when calls close. The price when you call does not count.", "One side per round. If nobody is on the other side, you get your money back."]
        }
        exact={
          pair?.multiExchange ? null : (
            <>
              <p>{START_RULE}</p>
              <p>{END_RULE}</p>
              <p>{TOO_FEW_RULE}</p>
            </>
          )
        }
        link={{ href: "/how-it-works", label: "How it works" }}
      />
      <LiveCalls market={market} nextRound={openRound} nowSec={now} onOpen={site.openWatch} agents={agents} agentsLoading={loading} index={4} />
    </MarketLayout>
  );
}
