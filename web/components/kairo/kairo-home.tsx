"use client";

import Link from "next/link";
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
import { tabsFor } from "@/lib/home-tabs";
import { waitingSide } from "@/lib/hot-round";
import { MatchupRow } from "@/lib/matchup-row";
import { readShare, sharedNote, type Shared } from "@/lib/share-link";
import { hourPoints, lastPrice, usePriceFeed } from "@/lib/price-feed";
import { LIVE_PRICE_SHORT } from "@/lib/price-rule";
import { withGuideCalls } from "@/lib/guide-merge";
import { noteOf, useAgentNotes } from "@/lib/use-agent-notes";
import { useGuideCalls } from "@/lib/use-guide-calls";
import { useNowSeconds } from "@/lib/use-now";
import { useStartPrice } from "@/lib/use-start-price";
import { START_DIFFERS, startsDiffer } from "@/lib/chain-start";
import { useChainStart } from "@/onchain/useChainStart";
import {
  useAgentStats,
  EVENT_CONTRACT,
  useAllRounds,
  useEventPositions,
  useEvents,
  useMarkets,
  useMyOlderRounds,
  useMyPositions,
  type Round,
} from "@/onchain";

import { AgentLeaderboard } from "./agent-leaderboard";
import { AgentStrip } from "./agent-strip";
import { ChartSheet } from "./chart-sheet";
import { EventCallSheet } from "./event-call-sheet";
import { EventCalls } from "./event-calls";
import { LocalView, RealWorldView } from "./event-views";
import { HomeTabs, PANEL_ID, tabId, TabSync, useHomeTab } from "./home-tabs";
import { LiveCalls } from "./live-calls";
import { LivePill } from "./live-pill";
import { MarketCard } from "./market-card";
import { MarketSection } from "./market-section";
import { MatchupCard } from "./matchup-card";
import { PhoneMenu } from "./phone-menu";
import { RoundCardProvider } from "./round-card";
import { WalletButton } from "./wallet-button";
import { YourCall, type Side } from "./your-call";
import { WatchSheet, type Watch } from "./watch-sheet";
import { YourCalls } from "./your-calls";
import { usePlayer } from "@/onchain/usePlayer";

// The agreed phone-first layout (docs/WEBSITE.md), top to bottom:
// Same components on phone and laptop, only arranged differently. Top to bottom: the market cards (one row, each with
// its last-hour line), the four agents (a row of robot heads, details of the selected one underneath), Your call, Live
// calls (of the selected market), Your calls, then the agent leaderboard. On a laptop it is two columns: the agents and
// Live calls in the left column beside Your call (both columns end at the same height), then Your calls beside the
// leaderboard. The full chart opens from the selected card (a sheet from the bottom on a phone, a centred panel on a laptop).
// Only the prices are real data right now: one Bitfinex feed (lib/price-feed.ts) supplies every number.
// Rounds, money and the agents' records are read from the contract; prices come from Bitfinex.

/** Coin vs Coin pairs not live yet (SOL vs HYPE), shown as Coming soon cards; gone once the deployment has their market. */
const SOON_MATCHUPS = comingSoonPairs(LIVE_MATCHUPS.map((p) => p.key));

/** The tabs of this network: Real World and Local only where their contract exists (onchain/eventAddresses.ts). */
const TABS = tabsFor(EVENT_CONTRACT);
const RATIO_IDS = MARKETS.filter((m) => m.kind === "ratio").map((m) => m.id);

export function KairoHome() {
  const [tab, goTab] = useHomeTab(TABS, RATIO_IDS);
  const onArena = tab === "up-or-down" || tab === "coin-vs-coin";
  // Each of the two price tabs remembers its own market.
  const [coin, setCoin] = React.useState<MarketKey>("BTC");
  const [pair, setPair] = React.useState<MarketKey | null>(LIVE_MATCHUPS[0]?.key ?? null);
  const selected = tab === "coin-vs-coin" && pair ? pair : coin;
  const setSelected = React.useCallback((key: MarketKey) => (isMatchupKey(key) ? setPair(key) : setCoin(key)), []);
  // The time frame (round length in seconds: 300 = 5 min, the default, or 600 = 10 min). Picked in the call panel.
  const [frame, setFrame] = React.useState<number>(DEFAULT_FRAME);
  const [side, setSide] = React.useState<Side | null>(null);
  const [amount, setAmount] = React.useState("1");
  const [backing, setBacking] = React.useState<AgentKey | null>(null);
  const [chartOpen, setChartOpen] = React.useState(false);
  // the round open in the watch sheet (after a call, or when a call is tapped in Your calls or Live calls)
  const [watch, setWatch] = React.useState<Watch | null>(null);
  const openWatch = React.useCallback(
    (marketId: number, roundIndex: number) =>
      setWatch({ marketId, roundIndex }),
    [],
  );
  const closeWatch = React.useCallback(() => setWatch(null), []);
  // share link: start. A link like /?market=3&round=42 opens on that market and time frame with the call panel in view.
  // It picks nothing else: no side, no amount, no call. Works the same with or without a wallet. Read in the browser only.
  const [shared, setShared] = React.useState<Shared | null>(null);
  React.useEffect(() => {
    const s = readShare(window.location.search, MARKETS);
    if (!s) return;
    const pick = window.setTimeout(() => {
      setShared(s);
      setSelected(s.key as MarketKey);
      setFrame(s.roundSeconds);
    }, 0);
    const scroll = window.setTimeout(() => document.getElementById("your-call")?.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
    return () => {
      window.clearTimeout(pick);
      window.clearTimeout(scroll);
    };
  }, [setSelected]);
  // share link: end
  const { address: me } = usePlayer();
  const backingAgent = AGENTS.find((a) => a.key === backing) ?? null;
  // Tapping "Back this agent": remember it, and on a phone (one column) bring the call card into view.
  const backAgent = React.useCallback((key: AgentKey | null) => {
    setBacking(key);
    if (key !== null && window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("your-call")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);
  const feed = usePriceFeed();
  const now = useNowSeconds();
  const nowMs = now === null ? null : now * 1000;
  // Real World and Local: the markets, this wallet's calls in them, and the market open in their call panel
  const { events, failed: eventsFailed } = useEvents();
  const eventPositions = useEventPositions(events?.length ?? 0);
  const [eventCall, setEventCall] = React.useState<{ id: number; yes: boolean } | null>(null);
  const closeEventCall = React.useCallback(() => setEventCall(null), []);
  const onEventCall = React.useCallback((id: number, yes: boolean) => setEventCall({ id, yes }), []);
  // The selected coin + time frame is ONE market on the chain; the timer, call panel and live calls follow it.
  const market = marketFor(selected, frame);
  const sideWords = pickWords(market); // the agents' picks in the call panel's words on Coin vs Coin ("ETH does better"), else null
  // Everything about rounds and money comes from the contract (read every few seconds); null until it has been read.
  const { markets: chainMarkets } = useMarkets();
  const { roundsByMarket } = useAllRounds(chainMarkets);
  // The wallet's own calls also reach older rounds, so a refund or a win that is still waiting stays claimable after the first hour.
  const olderRounds = useMyOlderRounds(chainMarkets, roundsByMarket);
  const myRounds = React.useMemo(() => {
    if (!roundsByMarket) return null;
    const all: Record<number, Round[]> = {};
    for (const id of Object.keys(roundsByMarket)) all[Number(id)] = [...roundsByMarket[Number(id)], ...(olderRounds?.[Number(id)] ?? [])];
    return all;
  }, [roundsByMarket, olderRounds]);
  const { positions } = useMyPositions(chainMarkets, myRounds ?? {});
  const chainOf = (id: number) =>
    chainMarkets?.find((c) => c.id === id) ?? null;
  // The start price of the round running now (the one before the next callable round), once the contract has recorded it.
  const selectedChain = chainOf(market.id);
  // each agent's record and its call for the selected market's open round, read from the chain
  const chainAgentLive = useAgentStats(
    roundsByMarket,
    (id) => chainOf(id)?.nextRound ?? null,
    market.id,
  );
  // The three AI agents' one-sentence reasons for that open round (or that the AI could not decide), from the runner's notes.
  const openRound = selectedChain?.nextRound ?? null;
  // what a share link did, for the call panel (null when the page was not opened from one)
  const shareNote = sharedNote(shared, market.id, openRound, market.kind === "ratio" ? market.pair.replace("/", " or ") : undefined);
  const notes = useAgentNotes(market.id, openRound === null ? [] : [openRound]);
  // The guide calls: every agent's call on every round, made whether or not anyone plays (no money, nothing on chain).
  const guide = useGuideCalls(market.id, openRound);
  const agentLive = React.useMemo(() => {
    const out = { ...chainAgentLive };
    if (openRound === null) return out;
    for (const a of AGENTS) {
      if (!a.ai) continue;
      const n = noteOf(notes, openRound, a.key);
      // the reason goes with the call the chain shows (the note is written a moment after the call lands)
      if (n?.s === "called") {
        if (out[a.key]?.call === n.c) out[a.key] = { ...out[a.key], reason: n.t, ruleReason: n.src === "rule" };
      }
      else if (n?.s === "skipped" && !out[a.key]?.call) out[a.key] = { ...out[a.key], skipped: true };
    }
    return withGuideCalls(out, guide);
  }, [chainAgentLive, notes, openRound, guide]);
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
  const nextRound = selectedChain
    ? roundsByMarket?.[market.id]?.find(
        (x) => x.roundIndex === selectedChain.nextRound,
      )
    : undefined;
  const priceOf = (key: MarketKey) => lastPrice(feed.candles[key]);
  const pointsOf = (key: MarketKey) =>
    nowMs === null ? null : hourPoints(feed.candles[key], nowMs);
  // The round of a market that takes calls now, as the contract has it (for the flame on its card)
  const callableRound = (id: number) => {
    const c = chainOf(id);
    return c ? roundsByMarket?.[id]?.find((x) => x.roundIndex === c.nextRound) : undefined;
  };
  const feedFailed =
    feed.status === "reconnecting" &&
    COINS.every((c) => feed.candles[c.key] === null);

  const eventRows =
    events && eventPositions?.length && now !== null ? <EventCalls positions={eventPositions} events={events} nowSec={now} /> : null;

  return (
    <RoundCardProvider roundsByMarket={roundsByMarket} nowSec={now} me={me}>
      <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-4 sm:px-8 sm:py-8">
        {/* Top bar */}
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
              className="hidden px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
            >
              How it works
            </Link>
            <PhoneMenu />
            <WalletButton />
          </div>
        </header>

        <TabSync />
        <HomeTabs tabs={TABS} tab={tab} onTab={goTab} />

        <div role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(tab)} className="flex flex-col gap-6 lg:gap-8">
          {tab === "real-world" ? <RealWorldView events={events} failed={eventsFailed} nowSec={now} onCall={onEventCall} /> : null}
          {tab === "local" ? <LocalView events={events} failed={eventsFailed} nowSec={now} onCall={onEventCall} /> : null}
          {onArena ? null : (
            <YourCalls positions={positions} roundsByMarket={myRounds} nowSec={now} onOpen={openWatch} index={2} events={eventRows} noFirstCallLink />
          )}

          {/* 1. Up or Down: one card per coin (name, live price, last hour), all three in ONE row, also on a phone.
            Tapping a card picks that market in the call panel. */}
          {tab === "up-or-down" ? (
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
                  waiting={waitingSide(callableRound(m.id), now)}
                  index={i}
                />
              );
            })}
          </div>
          </MarketSection>
          ) : null}

          {/* 2. Coin vs Coin (ETH vs BTC; only when the deployment has such markets, 1-hour rounds only): one head-to-head card
            per pair. On a laptop the cards share a row (1 full width, 2 halves, 3 thirds, then a new row); on a phone each is full
            width (lib/matchup-row.ts). The two coins' last-hour changes come from their own last-hour points (the coin cards' lines). */}
          {tab === "coin-vs-coin" && LIVE_MATCHUPS.length ? (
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
                      waiting={waitingSide(callableRound(m.id), now)}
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
          {onArena ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
              <AgentStrip
                backing={backing}
                onBack={backAgent}
                live={agentLive}
                pickWords={sideWords}
                className="order-2 lg:order-none"
              />
              <LiveCalls
                market={market}
                nextRound={selectedChain?.nextRound ?? null}
                nowSec={now}
                onOpen={openWatch}
                index={6}
                className="order-3 lg:order-none"
              />
              <YourCalls
                positions={positions}
                roundsByMarket={myRounds}
                nowSec={now}
                onOpen={openWatch}
                index={7}
                className="order-4 lg:order-none"
                events={eventRows}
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
              pickWords={sideWords}
              index={8}
              className="order-5 lg:order-none"
            />
            </div>
          </div>
          ) : null}
        </div>

        <EventCallSheet
          event={eventCall ? (events?.[eventCall.id] ?? null) : null}
          startYes={eventCall?.yes ?? true}
          position={eventPositions?.find((p) => p.id === eventCall?.id) ?? null}
          nowSec={now}
          onClose={closeEventCall}
        />

        <WatchSheet
          watch={watch}
          onClose={closeWatch}
          roundsByMarket={myRounds}
          positions={positions}
          candlesFor={(m) => feed.candles[m.key]}
          nowSec={now}
          me={me}
          onNext={(m) => {
            setSelected(m.key);
            setFrame(m.roundSeconds);
            goTab(isMatchupKey(m.key) ? "coin-vs-coin" : "up-or-down");
            // after the tab has drawn its call panel
            window.setTimeout(() => document.getElementById("your-call")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
          }}
        />

        <LivePill
          positions={positions}
          roundsByMarket={roundsByMarket}
          nowSec={now}
          hidden={watch !== null}
          onWatch={openWatch}
        />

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

        <footer className="mt-4 px-1 text-[11px] text-muted-foreground">
          {LIVE_PRICE_SHORT}{" "}
          <Link href="/how-it-works" className="underline underline-offset-2 hover:text-foreground">
            How it works
          </Link>
          .{" "}
          {feed.status === "reconnecting" && !feedFailed
            ? "Connection lost just now, showing the last prices while it reconnects."
            : null}
          Charts by{" "}
          <a
            href="https://www.tradingview.com/lightweight-charts/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            TradingView Lightweight Charts™
          </a>
          .
          <span className="mt-1 block">Beta experiment with small limits. Check your local rules. Not for use where prohibited.</span>
          <span className="mt-1 block">
            <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
              Privacy
            </Link>
            {" · "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
              Terms
            </Link>
          </span>
        </footer>
      </div>
    </RoundCardProvider>
  );
}
