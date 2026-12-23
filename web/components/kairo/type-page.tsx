"use client";

import Link from "next/link";
import * as React from "react";

import { COMING_SOON, comingSoonPairs } from "@/lib/coin-vs-coin";
import { COUNTRIES, isFinished, phaseOf, placesOf, TOPICS } from "@/lib/events";
import { typeHref, TYPES, typeOf, type TypeKey } from "@/lib/market-links";
import { coinArt } from "@/lib/market-titles";
import { COINS, DEFAULT_FRAME, frameWords, FRAMES_OF, LIVE_MATCHUPS, marketFor, TIME_FRAMES } from "@/lib/markets";
import { cn } from "@/lib/utils";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { Choices } from "./choices";
import { ListNote, MarketRow, RowList } from "./market-row";
import { eventRow, roundRow } from "./market-rows";
import { PastEvents } from "./past-events";
import { Picture } from "./picture";
import { PreviewCards } from "./preview-cards";
import { Section } from "./section";
import { useSite } from "./site-data";

/** Every market of one type: /markets/up-or-down, /markets/coin-vs-coin, /markets/real-world and /markets/local. */
export function TypePage({ type }: { type: TypeKey }) {
  const info = typeOf(type)!;
  return (
    <main className="flex flex-col gap-6">
      <TypeLinks current={type} />
      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] sm:text-[34px]">{info.label}</h1>
        <p className="mt-1 text-[14px] text-muted-foreground">{info.how}</p>
      </div>
      {type === "up-or-down" ? <UpOrDown /> : type === "coin-vs-coin" ? <CoinVsCoin /> : EVENT_CONTRACT ? <Events type={type} /> : <Previews type={type} />}
    </main>
  );
}

/** The four types as links, on the list pages. */
export function TypeLinks({ current }: { current: TypeKey }) {
  return (
    <nav
      aria-label="Types of market"
      // on a phone the row is wider than the screen: start with the current type in view
      ref={(nav) => {
        const on = nav?.querySelector<HTMLElement>("[aria-current]");
        if (nav && on) nav.scrollLeft = on.offsetLeft + on.offsetWidth - nav.clientWidth + 16;
      }}
      className="relative -mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-2 py-1">
        {TYPES.map((t) => (
          <li key={t.key}>
            <Link
              href={typeHref(t.key)}
              aria-current={t.key === current ? "page" : undefined}
              className={cn(
                "flex h-11 items-center whitespace-nowrap rounded-full border px-4 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                t.key === current ? "border-up bg-up text-[oklch(0.24_0.06_135)]" : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function UpOrDown() {
  const site = useSite();
  const { now } = site;
  const words = TIME_FRAMES.map(frameWords);
  const [frame, setFrame] = React.useState(frameWords(DEFAULT_FRAME));
  const seconds = TIME_FRAMES[words.indexOf(frame)] ?? DEFAULT_FRAME;
  if (now === null) return <ListNote>Loading</ListNote>;
  return (
    <>
      <Choices label="Round length" options={words} value={frame} onPick={setFrame} />
      <RowList>
        {COINS.filter((c) => FRAMES_OF[c.key].includes(seconds)).map((c) => (
          <MarketRow key={c.key} row={roundRow(marketFor(c.key, seconds), site, now)} nowSec={now} />
        ))}
      </RowList>
    </>
  );
}

function CoinVsCoin() {
  const site = useSite();
  const { now } = site;
  if (now === null) return <ListNote>Loading</ListNote>;
  return (
    <RowList>
      {LIVE_MATCHUPS.map((p) => (
        <MarketRow key={p.key} row={roundRow(marketFor(p.key, 3600), site, now)} nowSec={now} />
      ))}
      {/* a pair without a market on this network: named, but there is nothing to open or to call */}
      {comingSoonPairs(LIVE_MATCHUPS.map((p) => p.key)).map((p) => (
        <li key={p.key} data-testid="coming-soon" className="flex items-center gap-4 border-t border-border p-3.5 text-muted-foreground sm:p-4">
          <Picture arts={[p.a, p.b].map(coinArt).filter((a): a is string => a !== null)} className="size-[52px] opacity-60 sm:size-[60px]" />
          <span className="flex-1 text-[15px] font-semibold">
            {p.a} vs {p.b}
          </span>
          <span className="text-[13px] font-semibold">{COMING_SOON}</span>
        </li>
      ))}
    </RowList>
  );
}

function Events({ type }: { type: "real-world" | "local" }) {
  const { events, eventsFailed, now } = useSite();
  const [picked, setPicked] = React.useState("All");
  if (!events || now === null) return <ListNote>{eventsFailed ? "Could not read the markets from Arc. Trying again." : "Loading"}</ListNote>;
  const place = (e: EventRow) => placesOf(e, EVENT_CONTRACT);
  const here = events.filter((e) => (type === "local" ? place(e).country !== null : place(e).world));
  const groupOf = (e: EventRow): string => (type === "local" ? place(e).country! : e.topic);
  const live = here
    .filter((e) => !isFinished(phaseOf(e.status, e.lockTime, now)))
    // the ones that can be called come first, then those waiting for a result
    .sort((a, b) => Number(phaseOf(a.status, a.lockTime, now) !== "open") - Number(phaseOf(b.status, b.lockTime, now) !== "open") || a.lockTime - b.lockTime);
  const groups = (type === "local" ? COUNTRIES : TOPICS).filter((g) => live.some((e) => groupOf(e) === g));
  const group = (groups as readonly string[]).includes(picked) ? picked : "All";
  return (
    <>
      {groups.length > 1 ? <Choices label={type === "local" ? "Country" : "Topic"} options={["All", ...groups]} value={group} onPick={setPicked} /> : null}
      {live.length ? (
        <RowList>
          {live.filter((e) => group === "All" || groupOf(e) === group).map((e) => (
            <MarketRow key={e.id} row={eventRow(e, now)} nowSec={now} />
          ))}
        </RowList>
      ) : (
        <ListNote>No open markets right now. New ones will show up here.</ListNote>
      )}
      <Section id="past-results" heading="Past results">
        <PastEvents events={here} nowSec={now} />
      </Section>
    </>
  );
}

function Previews({ type }: { type: "real-world" | "local" }) {
  return (
    <Section id="opening-soon" heading="Opening soon">
      <p className="-mt-1 text-[14px] text-muted-foreground">A first look at the markets we are preparing. You cannot call them yet.</p>
      <PreviewCards where={type} />
    </Section>
  );
}
