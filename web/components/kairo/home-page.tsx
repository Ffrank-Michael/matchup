"use client";

import Link from "next/link";
import * as React from "react";

import { AGENTS } from "@/lib/agents";
import { closingSoon } from "@/lib/closing-soon";
import { formatChange, hourChange, leadLine, localClock, sideText } from "@/lib/coin-vs-coin";
import { COUNTRIES, phaseOf, placesOf } from "@/lib/events";
import { liquidityOf, sideOdds } from "@/lib/event-odds";
import { shortTitle } from "@/lib/event-title";
import { eventHref, marketHref, typeHref, TYPES, type TypeKey } from "@/lib/market-links";
import { coinName, roundTitle } from "@/lib/market-titles";
import { COINS, DEFAULT_FRAME, formatUsd, frameWords, LIVE_MATCHUPS, marketFor, MARKETS, type MarketKey } from "@/lib/markets";
import { AI_NOTE_LABEL } from "@/lib/use-agent-notes";
import { useAgentPicks } from "@/lib/use-market-agents";
import { GUIDE_LABEL } from "@/lib/use-guide-calls";
import { cn } from "@/lib/utils";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { AgentAvatar } from "./agent-avatar";
import { EventCalls } from "./event-calls";
import { ListNote, MarketRow, RowList, type Row } from "./market-row";
import { eventRow, roundRow } from "./market-rows";
import { Picture } from "./picture";
import { Section } from "./section";
import { useSite } from "./site-data";
import { Ticker, type TickerItem } from "./ticker";
import { INK } from "./tile";
import { YourCalls } from "./your-calls";

const PICTURES: Record<TypeKey, readonly string[]> = { "up-or-down": ["bitcoin"], "coin-vs-coin": ["ethereum", "solana"], "real-world": ["ai"], local: ["nigeria", "united-states"] };
const FIRST_ROWS = 8;
/** The markets the agents' picks are read for: the shortest round of each coin, and each pair. */
const PICK_MARKETS = [...COINS.map((c) => marketFor(c.key, DEFAULT_FRAME)), ...LIVE_MATCHUPS.map((p) => marketFor(p.key, 3600))];
const isListed = (e: EventRow) => {
  const p = placesOf(e, EVENT_CONTRACT);
  return p.world || p.country !== null; // our own rehearsals are never listed
};
const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function HomePage() {
  const site = useSite();
  const { now, events } = site;
  const open = now === null ? [] : (events ?? []).filter((e) => isListed(e) && phaseOf(e.status, e.lockTime, now) === "open").sort((a, b) => a.lockTime - b.lockTime);
  const eventRows = events && site.eventPositions?.length && now !== null ? <EventCalls positions={site.eventPositions} events={events} nowSec={now} /> : null;
  return (
    <main className="flex flex-col gap-9 lg:gap-12">
      <h1 className="sr-only">Matchup markets</h1>
      <Ticker items={tickerItems(site, open)} />
      <Tiles open={open} />
      <ClosingSoon open={open} />
      <AgentPicks />
      <YourCalls positions={site.positions} roundsByMarket={site.myRounds} nowSec={now} onOpen={site.openWatch} index={3} events={eventRows} />
    </main>
  );
}

const tone = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : undefined);

/** Coins with a live price, pairs with a live lead, and the open Real World and Local markets with their odds. */
function tickerItems(site: ReturnType<typeof useSite>, open: EventRow[]): TickerItem[] {
  return [
    ...COINS.flatMap((c): TickerItem[] => {
      const price = site.priceOf(c.key);
      const change = hourChange(site.pointsOf(c.key));
      if (price === null) return [];
      return [{ key: c.key, name: coinName(c.key), value: [formatUsd(price), change === null ? null : formatChange(change)].filter(Boolean).join("  "), href: marketHref(marketFor(c.key, DEFAULT_FRAME)), tone: tone(change ?? 0) }];
    }),
    ...LIVE_MATCHUPS.flatMap((p): TickerItem[] => {
      const line = pairLine(site, p);
      return line ? [{ key: p.key, name: `${p.a} vs ${p.b}`, value: line, href: marketHref(marketFor(p.key, 3600)) }] : [];
    }),
    ...open.map((e): TickerItem => ({ key: `event-${e.id}`, name: shortTitle(e), value: `YES ${sideOdds(liquidityOf(e.liquidity), e.yes).yes}`, href: eventHref(e.id) })),
  ];
}

function pairLine(site: ReturnType<typeof useSite>, p: { a: MarketKey; b: MarketKey }): string | null {
  const a = hourChange(site.pointsOf(p.a));
  const b = hourChange(site.pointsOf(p.b));
  return a === null || b === null ? null : leadLine(p.a, p.b, a, b);
}

/** The four types of market, each with a picture, how it works and one live fact. */
function Tiles({ open }: { open: EventRow[] }) {
  const site = useSite();
  const btc = site.priceOf("BTC");
  const pair = LIVE_MATCHUPS[0];
  const loading = !EVENT_CONTRACT ? "Opening soon" : site.eventsFailed ? "Could not load, trying again" : "Loading";
  const world = open.filter((e) => placesOf(e, EVENT_CONTRACT).world);
  const local = open.filter((e) => placesOf(e, EVENT_CONTRACT).country);
  const places = COUNTRIES.filter((c) => local.some((e) => placesOf(e, EVENT_CONTRACT).country === c));
  const count = (n: number) => `${n} open ${n === 1 ? "market" : "markets"}`;
  const fact: Record<TypeKey, string> = {
    "up-or-down": btc === null ? (site.feedFailed ? "Price unavailable" : "Loading") : `Bitcoin ${formatUsd(btc)} now`,
    "coin-vs-coin": pair ? (pairLine(site, pair) ?? (site.feedFailed ? "Prices unavailable" : "Loading")) : "Opening soon",
    "real-world": site.events === null ? loading : count(world.length),
    local: site.events === null ? loading : places.length ? `${count(local.length)}: ${places.join(", ")}` : count(0),
  };
  return (
    <Section id="markets" heading="Markets">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TYPES.map((t, i) => (
          <li key={t.key} className="kairo-rise flex" style={{ animationDelay: `${i * 60}ms` }}>
            <Link href={typeHref(t.key)} data-testid={`tile-${t.key}`} className={cn("flex w-full flex-col overflow-hidden rounded-[22px] border border-border bg-card transition-colors hover:border-foreground/30", ring)}>
              <Picture arts={PICTURES[t.key]} className="h-[72px] w-full rounded-none sm:h-[96px]" />
              <span className="flex flex-1 flex-col p-3.5 sm:p-4">
                <span className="text-[16px] font-semibold leading-tight tracking-[-0.01em] sm:text-[18px]">{t.label}</span>
                <span className="mt-1.5 text-[12px] leading-snug text-muted-foreground sm:text-[13px]">{t.how}</span>
                <span data-testid={`fact-${t.key}`} className="mt-auto pt-3 text-[12px] font-semibold leading-snug text-up sm:text-[13px]">
                  {fact[t.key]}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Every type in one list, the one that closes first on top. A coin is listed once, with its round that closes next. */
function ClosingSoon({ open }: { open: EventRow[] }) {
  const site = useSite();
  const { now } = site;
  const [all, setAll] = React.useState(false);
  if (now === null) return <Section id="closing-soon" heading="Closing soon"><ListNote>Loading</ListNote></Section>;
  const rows = closingSoon<Row & { subject: string }>(
    [...MARKETS.map((m) => ({ ...roundRow(m, site, now), subject: m.key })), ...open.map((e) => ({ ...eventRow(e, now), subject: `event-${e.id}` }))],
    now,
  );
  return (
    <Section id="closing-soon" heading="Closing soon">
      <RowList>
        {(all ? rows : rows.slice(0, FIRST_ROWS)).map((r) => (
          <MarketRow key={r.key} row={r} nowSec={now} />
        ))}
      </RowList>
      {EVENT_CONTRACT && site.events === null ? <p role="status" className="px-1 text-[12px] text-muted-foreground">{site.eventsFailed ? "Could not read the Real World and Local markets. Trying again." : "Loading more markets"}</p> : null}
      {rows.length > FIRST_ROWS && !all ? (
        <button type="button" onClick={() => setAll(true)} className={cn("h-11 self-center rounded-full border border-border px-5 text-[13px] font-semibold hover:bg-muted", ring)}>
          Show all {rows.length}
        </button>
      ) : null}
    </Section>
  );
}

const COLUMNS = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" } as const;

/** The newest pick of each agent, with its reason. */
function AgentPicks() {
  const site = useSite();
  const { picks, loading } = useAgentPicks(PICK_MARKETS.flatMap((m) => {
    const c = site.chainOf(m.id);
    return c ? [{ marketId: m.id, round: c.nextRound }] : [];
  }));
  return (
    <Section id="agents" heading="What the agents are calling">
      {picks.length ? (
        <>
          <ul className={cn("grid grid-cols-1 gap-3", COLUMNS[picks.length as 1 | 2 | 3 | 4])}>
            {picks.map((p) => {
              const agent = AGENTS.find((a) => a.key === p.agent)!;
              const market = MARKETS.find((m) => m.id === p.marketId)!;
              return (
                <li key={p.agent} data-testid={`pick-${p.agent}`} className="flex flex-col rounded-[22px] border border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    <AgentAvatar agent={agent} call={p.call} size={48} />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold leading-tight" style={{ color: agent.colour }}>{agent.name}</p>
                      <span className="mt-1.5 inline-block rounded-full px-2.5 py-1 text-[12px] font-bold leading-none" style={{ background: p.call === "UP" ? "var(--color-up)" : "var(--color-down)", color: INK }}>
                        {sideText(market, p.call)}
                      </span>
                    </div>
                  </div>
                  <Link href={marketHref(market)} className={cn("mt-3 rounded-md text-[13px] font-semibold leading-snug hover:underline hover:underline-offset-4", ring)}>
                    {roundTitle(market)} <span className="font-normal text-muted-foreground">{frameWords(market.roundSeconds)}</span>
                  </Link>
                  <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{p.reason ? <span className="italic">&ldquo;{p.reason}&rdquo;</span> : agent.how}</p>
                  {p.at ? <p className="mt-auto pt-2 text-[11px] text-muted-foreground">Made at {localClock(p.at)}</p> : null}
                </li>
              );
            })}
          </ul>
          <p className="px-1 text-[11px] text-muted-foreground">
            {AI_NOTE_LABEL}s are written by AI models and are not advice. {GUIDE_LABEL}, unless the market&apos;s page shows a transaction.
          </p>
        </>
      ) : (
        <ListNote>{loading ? "Loading" : "No agent has a pick for the rounds open now."}</ListNote>
      )}
    </Section>
  );
}
