import { formatChange, hourChange } from "@/lib/coin-vs-coin";
import { artOf, countryOf, PHASE_TEXT, phaseOf, usesTestPrices } from "@/lib/events";
import { liquidityOf, sideOdds } from "@/lib/event-odds";
import { shortTitle } from "@/lib/event-title";
import { waitingLine, waitingSide } from "@/lib/hot-round";
import { eventHref, marketHref } from "@/lib/market-links";
import { roundTitle } from "@/lib/market-titles";
import { formatUsd, frameWords, matchupOf, secondsToNextLock, type Market } from "@/lib/markets";
import { EVENT_CONTRACT, usdc, type EventRow } from "@/onchain";

import type { Row } from "./market-row";
import { coinArts } from "./picture";
import { sideNames } from "./round-call";
import type { useSite } from "./site-data";

type Site = ReturnType<typeof useSite>;

/** An Up or Down or Coin vs Coin market as a list row. The time left is the page's own clock against the contract's fixed schedule. */
export function roundRow(market: Market, site: Site, nowSec: number): Row {
  const names = sideNames(market);
  const round = site.openRoundOf(market.id);
  const up = round?.upTotal ?? 0n;
  const down = round?.downTotal ?? 0n;
  const ratio = matchupOf(market.key);
  const price = ratio ? null : site.priceOf(market.key);
  const change = ratio ? null : hourChange(site.pointsOf(market.key));
  const line = (total: bigint, none: string) => (total > 0n ? `${usdc(total)} called` : none);
  return {
    key: `round-${market.id}`,
    arts: coinArts(market),
    title: roundTitle(market),
    href: marketHref(market),
    meta: [`${frameWords(market.roundSeconds)} round`, price === null ? null : formatUsd(price), change === null ? null : `${formatChange(change)} last hour`].filter(Boolean).join(" · "),
    closesAt: nowSec + secondsToNextLock(nowSec, market.lockOffset, market.roundSeconds),
    sides: [
      { name: names.UP, line: line(up, ratio ? "Does better" : "Ends higher"), href: marketHref(market, "UP") },
      { name: names.DOWN, line: line(down, ratio ? "Does better" : "Ends lower"), href: marketHref(market, "DOWN") },
    ],
    note: waitingLine(waitingSide(round, nowSec), names) ?? (round && up + down === 0n ? "Be the first to call" : null),
  };
}

/** A Real World or Local market as a list row, with the chance and what $1 pays on both sides. */
export function eventRow(e: EventRow, nowSec: number): Row {
  const country = countryOf(e, EVENT_CONTRACT);
  const phase = phaseOf(e.status, e.lockTime, nowSec);
  const odds = sideOdds(liquidityOf(e.liquidity), e.yes);
  return {
    key: `event-${e.id}`,
    arts: [artOf(e, country)],
    title: shortTitle(e),
    href: eventHref(e.id),
    meta: [e.topic, country, usesTestPrices(e) ? "Test prices" : null].filter(Boolean).join(" · "),
    closesAt: e.lockTime,
    sides: phase === "open" ? [{ name: "YES", line: odds.yes, href: eventHref(e.id, "YES") }, { name: "NO", line: odds.no, href: eventHref(e.id, "NO") }] : null,
    state: PHASE_TEXT[phase],
  };
}
