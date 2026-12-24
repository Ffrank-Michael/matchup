"use client";

import * as React from "react";

import { AGENTS, type AgentKey } from "@/lib/agents";
import { rememberBacked } from "@/lib/backed";
import {
  COINS,
  DEFAULT_FRAME,
  FRAMES_OF,
  isMatchupKey,
  LIVE_MATCHUPS,
  MARKETS,
  marketFor,
  secondsToNextLock,
  type MarketKey,
} from "@/lib/markets";
import { COIN_VS_COIN_HEADING, COIN_VS_COIN_ROUNDS, comingSoonPairs, pickWords, UP_OR_DOWN_HEADING } from "@/lib/coin-vs-coin";
import { comingSoonCards } from "@/lib/coming-soon-card";
import { waitingSide } from "@/lib/hot-round";
import { marketFromSearch, tabFromSearch, type TabKey } from "@/lib/market-links";
import { MatchupRow } from "@/lib/matchup-row";
import { readShare, sharedNote } from "@/lib/share-link";
import { useMarketAgents } from "@/lib/use-market-agents";
import { useSearch } from "@/lib/use-search";
import { useStartPrice } from "@/lib/use-start-price";
import { START_DIFFERS, startsDiffer } from "@/lib/chain-start";
import { useChainStart } from "@/onchain/useChainStart";

import { AgentLeaderboard } from "./agent-leaderboard";
import { AgentStrip } from "./agent-strip";
import { BigMarket } from "./big-market";
import { ChartSheet } from "./chart-sheet";
import { EventCalls } from "./event-calls";
import { EventsView } from "./events-view";
import { AddressSync, HomeTabs, PANEL_ID, tabId } from "./home-tabs";
import { LiveCalls } from "./live-calls";
import { MarketCard } from "./market-card";
import { MarketSection } from "./market-section";
import { MatchupCard } from "./matchup-card";
import { useSite } from "./site-data";
import { YourCall, type Side } from "./your-call";
import { YourCalls } from "./your-calls";

// The agreed phone-first layout (docs/WEBSITE.md). The header and footer are in site-frame.tsx, the live data in site-data.tsx.
//   Tabs: Up or Down (the home page), Coin vs Coin, Real World, Local. The open one is in the address (lib/market-links.ts).
//   Up or Down: one big Real World or Local market, then the coin cards, the Coin vs Coin cards and the tiles under them.
//   Coin vs Coin: its cards, then the same tiles for the chosen pair.
//   Real World and Local: only their own markets (events-view.tsx).
// The tiles are the same on phone and laptop, only arranged differently: the four agents (a row of robot heads, details of the
// selected one underneath), Your call, Live calls (of the selected market), Your calls, then the agent leaderboard.
// Rounds, money and the agents' records are read from the contract; prices come from Bitfinex.

/** Coin vs Coin pairs not live yet (SOL vs HYPE), shown as Coming soon cards; gone once the deployment has their market. */
const SOON_MATCHUPS = comingSoonPairs(LIVE_MATCHUPS.map((p) => p.key));

export function KairoHome() {
  const search = useSearch();
  const tab = tabFromSearch(search, MARKETS);
  return (
    <main className="flex flex-col">
      <h1 className="sr-only">Matchup markets</h1>
      <AddressSync />
      <HomeTabs tab={tab} />
      <div role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(tab)} className="flex flex-col gap-6 lg:gap-8">
        {tab === "up-or-down" || tab === "coin-vs-coin" ? (
          // the key: another tab, or a link to another market, starts fresh (no side or amount is carried over)
          <CoinMarkets key={`${tab} ${marketFromSearch(search, MARKETS)?.id}`} tab={tab} search={search} />
        ) : (
          <EventsView where={tab} />
        )}
      </div>
    </main>
  );
}

function CoinMarkets({ tab, search }: { tab: Extract<TabKey, "up-or-down" | "coin-vs-coin">; search: string }) {
  const { now, nowMs, feed, feedFailed, priceOf, pointsOf, chainOf, roundsByMarket, openRoundOf, myRounds, positions, events, eventPositions, me, next, openWatch } = useSite();
  // A link like /?market=3&round=42 opens on that market and time frame with the call panel in view. It picks nothing else: no
  // side, no amount, no call. Works the same with or without a wallet.
  const linked = marketFromSearch(search, MARKETS);
  const [selected, setSelected] = React.useState<MarketKey>(linked?.key ?? (tab === "coin-vs-coin" && LIVE_MATCHUPS.length ? LIVE_MATCHUPS[0].key : "BTC"));
  // The time frame (round length in seconds: 300 = 5 min, the default, or 600 = 10 min). Picked in the call panel.
  const [frame, setFrame] = React.useState<number>(linked?.roundSeconds ?? DEFAULT_FRAME);
  React.useEffect(() => {
    if (!linked) return;
    const scroll = window.setTimeout(() => document.getElementById("your-call")?.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
    return () => window.clearTimeout(scroll);
  }, [linked]);
  // "Call the next round" in the watch sheet
  const [seenNext, setSeenNext] = React.useState(next);
  if (next !== seenNext) {
    setSeenNext(next);
    if (next && (tab === "up-or-down" || isMatchupKey(next.market.key))) {
      setSelected(next.market.key);
      setFrame(next.market.roundSeconds);
    }
  }
  const [side, setSide] = React.useState<Side | null>(null);
  const [amount, setAmount] = React.useState("1");
  const [backing, setBacking] = React.useState<AgentKey | null>(null);
  const [chartOpen, setChartOpen] = React.useState(false);
  const backingAgent = AGENTS.find((a) => a.key === backing) ?? null;
  // Tapping "Back this agent": remember it, and on a phone (one column) bring the call card into view.
  const backAgent = React.useCallback((key: AgentKey | null) => {
    setBacking(key);
    if (key !== null && window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("your-call")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);
  // The selected coin + time frame is ONE market on the chain; the timer, call panel and live calls follow it.
  const market = marketFor(selected, frame);
  const sideWords = pickWords(market); // the agents' picks in the call panel's words on Coin vs Coin ("ETH does better"), else null
  const selectedChain = chainOf(market.id);
  const openRound = selectedChain?.nextRound ?? null;
  // each agent's record and its call for the selected market's open round, with its reason
  const { agents: agentLive, loading: agentsLoading } = useMarketAgents(market, openRound, roundsByMarket);
  // what a share link did, for the call panel (null when the page was not opened from one)
  const shareNote = sharedNote(readShare(search, MARKETS), market.id, openRound, market.kind === "ratio" ? market.pair.replace("/", " or ") : undefined);
  // The start price that counts is the first relay update at or after the lock (P2-05): read from the chain as soon as it is
  // there. The contract also records it when it settles the round. The site's own Bitfinex lookup is only a cross-check.
  const runningRound = selectedChain
    ? roundsByMarket?.[market.id]?.find(
        (x) => x.roundIndex === selectedChain.nextRound - 1,
      )
    : undefined;
  const settledStart =
    runningRound && runningRound.startPrice !== null
      ? runningRound.startPrice / 10 ** market.decimals // 8 decimals for a coin, 18 for coin vs coin
      : null;
  const bitfinexStart = useStartPrice(market.key, runningRound?.lockTimeSec ?? null, now, settledStart);
  const chainStart = useChainStart(market.feed, runningRound?.lockTimeSec ?? null, now);
  const startPrice = settledStart ?? chainStart;
  const startNote = startsDiffer(chainStart, bitfinexStart) ? START_DIFFERS : null;
  // The money on the round that can be called now (the contract's next round).
  const nextRound = openRoundOf(market.id);
  const eventRows =
    events && eventPositions?.length && now !== null ? <EventCalls positions={eventPositions} events={events} nowSec={now} /> : null;

  return (
    <>
      {tab === "up-or-down" ? (
        <>
          <BigMarket />
          {/* 1. Up or Down: one card per coin (name, live price, last hour), all three in ONE row, also on a phone.
            Tapping a card picks that market in the call panel. */}
          <MarketSection id="up-or-down" heading={UP_OR_DOWN_HEADING}>
          <div className="grid grid-cols-3 gap-2 lg:gap-3">
            {COINS.map((c, i) => {
              const m = marketFor(c.key, frame);
              return (
                <MarketCard
                  key={c.key}
                  market={m}
                  price={priceOf(c.key)}
                  points={pointsOf(c.key)}
                  nowMs={nowMs}
                  feedFailed={feedFailed}
                  selected={c.key === selected}
                  onSelect={() => setSelected(c.key)}
                  onOpenChart={() => setChartOpen(true)}
                  waiting={waitingSide(openRoundOf(m.id), now)}
                  index={i}
                />
              );
            })}
          </div>
          </MarketSection>
        </>
      ) : null}

          {/* 2. Coin vs Coin (ETH vs BTC; only when the deployment has such markets, 1-hour rounds only): one head-to-head card
            per pair. On a laptop the cards share a row (1 full width, 2 halves, 3 thirds, then a new row); on a phone each is full
            width (lib/matchup-row.ts). The two coins' last-hour changes come from their own last-hour points (the coin cards' lines). */}
          {LIVE_MATCHUPS.length ? (
            <MarketSection id="coin-vs-coin" heading={COIN_VS_COIN_HEADING} note={COIN_VS_COIN_ROUNDS}>
              <MatchupRow pairs={LIVE_MATCHUPS.length + SOON_MATCHUPS.length}>
                {LIVE_MATCHUPS.map((p, i) => {
                  const m = marketFor(p.key, frame);
                  return (
                    <MatchupCard
                      key={p.key}
                      market={m}
                      a={p.a}
                      b={p.b}
                      pointsA={pointsOf(p.a)}
                      pointsB={pointsOf(p.b)}
                      feedFailed={feedFailed}
                      selected={p.key === selected}
                      onSelect={() => setSelected(p.key)}
                      onOpenChart={() => setChartOpen(true)}
                      waiting={waitingSide(openRoundOf(m.id), now)}
                      index={COINS.length + i}
                    />
                  );
                })}
                {/* SOL vs HYPE until its market is in the deployment file: a Coming soon card that cannot be used */}
                {comingSoonCards(SOON_MATCHUPS, COINS.length + LIVE_MATCHUPS.length)}
              </MatchupRow>
            </MarketSection>
          ) : null}

          {/* 2 to 6. The same tiles on phone and laptop, only arranged differently.
            Phone: one column in this order: your call, agents, live calls, your calls, leaderboard (the order classes).
            Laptop: two independent columns, each from the top at its natural height (nothing stretches, nothing sticks):
            [agents, live calls, your calls | your call, leaderboard].
            The wrapper is "contents" on a phone, so its tiles take part in the one-column order. */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
              <AgentStrip
                backing={backing}
                onBack={backAgent}
                live={agentLive}
                loading={agentsLoading}
                pickWords={sideWords}
                className="order-2 lg:order-none"
              />
              <LiveCalls
                market={market}
                nextRound={selectedChain?.nextRound ?? null}
                nowSec={now}
                onOpen={openWatch}
                agents={agentLive}
                agentsLoading={agentsLoading}
                index={6}
                className="order-3 lg:order-none"
              />
              <YourCalls
                positions={positions}
                roundsByMarket={myRounds}
                nowSec={now}
                onOpen={openWatch}
                events={eventRows}
                index={7}
                className="order-4 lg:order-none"
              />
            </div>
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
            <YourCall
              frames={FRAMES_OF[market.key]}
              frame={market.roundSeconds}
              onFrame={setFrame}
              market={market}
              secondsLeft={
                now === null
                  ? null
                  : secondsToNextLock(
                      now,
                      market.lockOffset,
                      market.roundSeconds,
                    )
              }
              side={side}
              onSide={setSide}
              amount={amount}
              onAmount={setAmount}
              backing={backingAgent}
              backingCall={backing ? (agentLive[backing]?.call ?? null) : null}
              onClearBacking={() => setBacking(null)}
              onCalled={(marketId, roundIndex) => {
                // a backed call: remember whom it copied (for the little avatar in Live calls and the receipt), then the chip is done
                if (backing && me) rememberBacked(me, marketId, roundIndex, backing);
                if (backing) setBacking(null);
                openWatch(marketId, roundIndex);
              }}
              chain={
                selectedChain
                  ? {
                      nextRound: selectedChain.nextRound,
                      minStake: selectedChain.minStake,
                      paused: selectedChain.paused,
                      upTotal: nextRound?.upTotal ?? 0n,
                      downTotal: nextRound?.downTotal ?? 0n,
                    }
                  : null
              }
              sharedNote={shareNote}
              index={5}
              className="order-1 lg:order-none"
            />
            <AgentLeaderboard
              backing={backing}
              onBack={backAgent}
              live={agentLive}
              loading={agentsLoading}
              pickWords={sideWords}
              index={8}
              className="order-5 lg:order-none"
            />
            </div>
          </div>

        <ChartSheet
          open={chartOpen}
          onClose={() => setChartOpen(false)}
          market={market}
          price={priceOf(market.key)}
          points={pointsOf(market.key)}
          candles={feed.candles[market.key]}
          nowMs={nowMs}
          feedFailed={feedFailed}
          startPrice={startPrice}
          startNote={startNote}
        />
    </>
  );
}
