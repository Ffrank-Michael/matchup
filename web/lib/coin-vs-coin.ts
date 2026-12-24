// The words the home page, the call panel and How it works use for the two kinds of market, in one place so they stay the same
// everywhere and the wording test (lib/site-wording.test.ts) can check them. Plain language, no em dashes.
//
// "Up or Down": BTC, ETH, SOL. Will the price be higher or lower at the end of the round?
// "Coin vs Coin": ETH vs BTC. Which coin does better over the hour? On the chain it is an UP/DOWN market whose price is one
// coin's USD price divided by the other's (lib/ratio.ts), but the page talks about the two coins, not the ratio.

/** The two sections of the home page (and of How it works). */
export const UP_OR_DOWN_HEADING = "Up or Down";
export const COIN_VS_COIN_HEADING = "Coin vs Coin";
/** Shown smaller next to the Coin vs Coin heading. */
export const COIN_VS_COIN_ROUNDS = "1 hour rounds";

// Where a Coin vs Coin price comes from (audit part 2, P2-13: say what really happens, and never that a price can be checked
// against Bitfinex, because the trades behind it are not published). The call panel has one short line that links to the
// paragraph on How it works.

/** The call panel's one line for a Coin vs Coin market, followed by a link (HOW_PRICES_WORK) to the paragraph below. */
export const RATIO_PRICES_LINE = "Prices are relayed from Bitfinex.";
/**
 * The exchanges a pair priced from several exchanges reads (SOL vs HYPE): the runner's sources, in runner/exchangePrices.mjs
 * PROPOSED_SOL_HYPE_LEG_RULES (lib/ratio-notice.test.ts checks the two lists match).
 */
export const MULTI_EXCHANGES = ["Coinbase", "Kraken", "Bitstamp", "Bitfinex"] as const;
/** "Coinbase, Kraken, Bitstamp and Bitfinex" */
const MULTI_EXCHANGE_NAMES = `${MULTI_EXCHANGES.slice(0, -1).join(", ")} and ${MULTI_EXCHANGES[MULTI_EXCHANGES.length - 1]}`;
/**
 * The same short line for a pair priced from several exchanges (SOL vs HYPE), in the same form as ETH vs BTC's. The exchanges and
 * the refund reasons are said once, on How it works (MULTI_EXCHANGE_RULE, under PRICES_SOURCE_HEADING), behind the link.
 */
export const RATIO_PRICES_LINE_MULTI = "Prices are relayed from several exchanges.";
/** The call panel's line for a pair: from several exchanges or from Bitfinex. */
export const ratioPricesLine = (multiExchange: boolean) => (multiExchange ? RATIO_PRICES_LINE_MULTI : RATIO_PRICES_LINE);
export const HOW_PRICES_WORK = "How prices work";
/** The anchor of that paragraph on How it works: /how-it-works#coin-vs-coin-prices */
export const RATIO_PRICES_ANCHOR = "coin-vs-coin-prices";
export const PRICES_SOURCE_HEADING = "Where the prices come from";
/** How far a price may be from Chainlink's own before the check turns it away (the relay's limit, 250 basis points). */
export const RATIO_CHECK_LIMIT = "2.5%";

/** "the ETH to BTC price", "the ETH to BTC and SOL to BTC prices". */
const priceNames = (names: readonly string[]) =>
  names.length > 1 ? `the ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} prices` : `the ${names[0]} price`;

/** How the prices from several exchanges are made, said once (SOL vs HYPE; runner/multiMedian.mjs). */
export const MULTI_EXCHANGE_RULE =
  `For a price from several exchanges, the runner reads a short window of trades on ${MULTI_EXCHANGE_NAMES}. Each exchange with enough trades gives its middle price, an exchange far from the others is left out, and the price is the middle of the rest. If fewer than two exchanges have enough trades, or the exchanges disagree, there is no price and everyone gets their money back.`;

/**
 * The How it works paragraph, in plain words. `pairs` are the live Coin vs Coin pairs as [first coin, second coin, from several
 * exchanges?]: "the ETH to BTC price from live Bitfinex trades", and for a pair priced from several exchanges (SOL vs HYPE)
 * "the SOL to HYPE price from live trades on several exchanges", with how those prices are made.
 */
export function ratioPricesParagraph(pairs: readonly (readonly [string, string] | readonly [string, string, boolean])[]): string {
  const name = ([a, b]: readonly [string, string, boolean?]) => `${a} to ${b}`;
  const bitfinex = pairs.filter((p) => !p[2]).map(name);
  const several = pairs.filter((p) => p[2]).map(name);
  const it = pairs.length > 1 ? "them" : "it";
  const sources = [
    bitfinex.length ? `${priceNames(bitfinex)} from live Bitfinex trades` : null,
    several.length ? `${priceNames(several)} from live trades on several exchanges` : null,
  ].filter(Boolean).join(" and ");
  return [
    `For ${COIN_VS_COIN_HEADING}, Matchup's price runner works out ${sources}${bitfinex.length && several.length ? "," : ""} and sends ${it} to the Arc chain at the start and at the end of each round.`,
    ...(several.length ? [MULTI_EXCHANGE_RULE] : []),
    `A Chainlink check turns away any price that is more than ${RATIO_CHECK_LIMIT} away from Chainlink's own number.`,
    "Inside that limit the runner picks the price, so players rely on Matchup to send it fairly.",
    "Every price sent is public on the chain.",
    "The trades behind each price are kept in Matchup's own log for now.",
  ].join(" ");
}

/**
 * How it works, Coin vs Coin: the round's price rules above are those of Up or Down (a window for BTC and ETH, a single trade for
 * SOL). A pair priced from several exchanges does not follow them; this line says so ("" when there is none). `names`: "SOL vs HYPE".
 */
export const multiExchangeNote = (names: readonly string[]) =>
  names.length ? `For ${names.join(" and ")}, each coin's start and end price comes from several exchanges instead (see "${PRICES_SOURCE_HEADING}" below).` : "";

/** The link back to the home page from How it works, Privacy and Terms. */
export const BACK_HOME = "Back to Matchup";

/**
 * How it works, step 1 ("Pick a market."): the two kinds, by their section names. `pairs` are the live Coin vs Coin markets
 * ("ETH vs BTC"); with none, only Up or Down is named.
 */
export function pickMarketLine(pairs: readonly string[]): string {
  const upOrDown = `${UP_OR_DOWN_HEADING}: BTC, ETH or SOL, in rounds of 5 minutes, 10 minutes, 30 minutes or 1 hour.`;
  return pairs.length ? `${upOrDown} ${COIN_VS_COIN_HEADING}: ${pairs.join(" or ")}, in ${COIN_VS_COIN_ROUNDS}.` : upOrDown;
}

/** The call panel's only time frame for a Coin vs Coin market, in place of the time frame buttons. */
export const ONE_HOUR_ROUND = "1 hour round";

/** A button on the call panel: "ETH does better". */
export const doesBetter = (coin: string) => `${coin} does better`;

/**
 * How an agent's pick is written for a market, in the same words as the call panel's buttons: for Coin vs Coin
 * { UP: "ETH does better", DOWN: "BTC does better" } (UP is the first coin on the chain); null for an Up or Down market,
 * which keeps UP and DOWN.
 */
export function pickWords(market: { kind: string; pair: string }): { UP: string; DOWN: string } | null {
  if (market.kind !== "ratio") return null;
  const [a, b] = market.pair.split("/");
  return { UP: doesBetter(a), DOWN: doesBetter(b) };
}

/** The explanation under the two buttons: what each side means, then the tie rule (the contract refunds equal prices). */
export const ratioSidesLine = (a: string, b: string) => `${a} does better: ${a} gains more, or loses less, than ${b}. ${b} does better: the other way round.`;
export const RATIO_TIE_LINE = "If they end equal, everyone is refunded.";

/** A price change in percent, from the first to the last point of the hour: 0.42 means +0.42%. Null without two prices. */
export function hourChange(points: readonly (readonly [number, number])[] | null): number | null {
  if (!points || points.length < 2) return null;
  const first = points[0][1];
  const last = points[points.length - 1][1];
  if (!(first > 0) || !(last > 0)) return null;
  return (last / first - 1) * 100;
}

/** "+0.42%", "−0.18%", "0.00%": two decimals, with the sign. */
export function formatChange(pct: number): string {
  const r = Math.round(pct * 100) / 100;
  if (r === 0) return "0.00%";
  return `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(2)}%`;
}

/** The tag on the panel of the coin that is ahead. */
export const AHEAD_TAG = "Ahead";

/** The end of the line under the panels: the changes are over the last hour. */
export const OVER_LAST_HOUR = "over the last hour";

/**
 * Who leads, for the line under the two panels: the leader and the gap ("0.43%", the difference of the two moves rounded to
 * two decimals), or leader null when they are level.
 */
export function lead(a: string, b: string, changeA: number, changeB: number): { leader: string | null; gap: string } {
  const gap = Math.round((changeA - changeB) * 100) / 100;
  return { leader: gap === 0 ? null : gap > 0 ? a : b, gap: `${Math.abs(gap).toFixed(2)}%` };
}

/** The same line as plain text: "BTC leads by 0.43% over the last hour", or "Level over the last hour". */
export function leadLine(a: string, b: string, changeA: number, changeB: number): string {
  const { leader, gap } = lead(a, b, changeA, changeB);
  return leader ? `${leader} leads by ${gap} ${OVER_LAST_HOUR}` : `Level ${OVER_LAST_HOUR}`;
}

/**
 * The call panel's line under the countdown: when the round being called runs, in the visitor's own clock, e.g.
 * "Round runs 4:01 PM to 5:01 PM, result right after". `start` and `end` are already written as local times.
 */
export const roundRunsLine = (start: string, end: string) => `Round runs ${start} to ${end}, result right after`;

/**
 * The start and end (unix seconds) of round `round` of a market: it starts at its lock, lockOffset + round * roundSeconds
 * (docs/RULES.md rule 2, the same rule as the contract and the Live calls list), and ends one round length later.
 */
export function roundWindow(market: { lockOffset: number; roundSeconds: number }, round: number): { start: number; end: number } {
  const start = market.lockOffset + round * market.roundSeconds;
  return { start, end: start + market.roundSeconds };
}

/** A unix time as the visitor's local clock time ("4:01 PM" or "16:01", as their device writes times). */
export const localClock = (unixSec: number) => new Date(unixSec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// ---- a Coin vs Coin round in words (the Watch panel, Your calls, round history, Live calls, the round card) ----
// Up or Down markets keep their own words ("▲ UP", "DOWN won", "The price is above the start price"); every helper below returns
// those unchanged for them. A Coin vs Coin market never shows UP, DOWN, an arrow or "price is above/below": only its two coins.

/** The little a helper needs of a market (lib/markets.ts Market). */
type SidesMarket = { kind: string; pair: string; sides: { UP: string; DOWN: string } };
type Side = "UP" | "DOWN";

const isRatio = (m: SidesMarket | null | undefined): boolean => m?.kind === "ratio";
/** ["ETH", "BTC"]: the first coin is UP on the chain, the second DOWN. */
const coinsOf = (m: SidesMarket) => m.pair.split("/") as [string, string];
const coinOf = (m: SidesMarket, side: Side) => coinsOf(m)[side === "UP" ? 0 : 1];

/** A call as shown on a pill or in a list: "▲ UP" / "▼ DOWN", or "ETH does better" (no arrow). */
export function sideText(m: SidesMarket | null | undefined, side: Side): string {
  if (isRatio(m)) return doesBetter(coinOf(m!, side));
  return `${side === "UP" ? "▲" : "▼"} ${m?.sides[side] ?? side}`;
}

/** How a round ended, after "Ended ·": "UP" / "DOWN" as before, or "ETH did better" / "Level". */
export function resultWords(m: SidesMarket | null | undefined, winner: Side | null): string | null {
  if (!isRatio(m)) return winner;
  return winner ? `${coinOf(m!, winner)} did better` : "Level";
}
/** The same, for "won" lines: "UP won" as before, or "ETH did better". */
export const wonWords = (m: SidesMarket | null | undefined, winner: Side) => (isRatio(m) ? `${coinOf(m!, winner)} did better` : `${m?.sides[winner] ?? winner} won`);

/** A Coin vs Coin round that ended level: the contract refunds it. */
export const RATIO_LEVEL_END = "Level, everyone is refunded.";
/** ... and while it is running. */
export const RATIO_LEVEL_NOW = "Level right now: neither coin is ahead.";

/** The Watch panel's big line when the player has no call: "ETH is ahead". */
export const leaderWords = (m: SidesMarket, lead: Side) => `${coinOf(m, lead)} is ahead`;

/** The line under "You're winning" / "You're losing": "ETH is ahead. ETH is up against BTC since the start." */
export function ratioLeadLine(m: SidesMarket, lead: Side): string {
  const [a, b] = coinsOf(m);
  return lead === "UP" ? `${a} is ahead. ${a} is up against ${b} since the start.` : `${b} is ahead. ${a} is down against ${b} since the start.`;
}

/** The round chart's caption: "Above the dashed line, ETH is ahead. Below it, BTC is ahead." */
export function ratioChartCaption(m: SidesMarket): string {
  const [a, b] = coinsOf(m);
  return `Above the dashed line, ${a} is ahead. Below it, ${b} is ahead.`;
}

/** A finished round in one line: "ETH moved -0.068% against BTC over the round" (positive: the first coin gained on the second). */
export function ratioMoveLine(m: SidesMarket, move: string): string {
  const [a, b] = coinsOf(m);
  return `${a} moved ${move} against ${b} over the round`;
}
/** The words behind "Details", with the raw start and end figures. */
export function ratioDetailsLine(m: SidesMarket): string {
  const [a, b] = coinsOf(m);
  return `The round compares the price of ${a} in ${b} at the start and at the end.`;
}
export const DETAILS = "Details";

/**
 * How a settled round ended, for the ENDED badge: { result, plain }. Up or Down as before ("UP", "DOWN", "Refunded"). Coin vs Coin:
 * "ETH did better", or "Level" when it was refunded because the start and end prices were the same (plain: shown as written), else
 * "Refunded" (one side only, or no price).
 */
export function endedWords(m: SidesMarket | null | undefined, winner: Side | null, refunded: boolean, start: number | null = null, end: number | null = null): { result: string | null; plain: boolean } {
  if (!isRatio(m)) return { result: winner ?? (refunded ? "Refunded" : null), plain: false };
  if (winner) return { result: resultWords(m, winner), plain: true };
  if (refunded && start !== null && end !== null && start === end) return { result: resultWords(m, null), plain: true };
  return { result: refunded ? "Refunded" : null, plain: false };
}

/**
 * The plain line under a finished Coin vs Coin call in Your calls: "You picked ETH. BTC did better.", or RATIO_LEVEL_END when the
 * round ended level; null for an Up or Down market, or a round with no winner that was not level (refunded for another reason).
 */
export function pickedLine(m: SidesMarket | null | undefined, side: Side, winner: Side | null, level: boolean): string | null {
  if (!isRatio(m)) return null;
  if (winner) return `You picked ${coinOf(m!, side)}. ${coinOf(m!, winner)} did better.`;
  return level ? RATIO_LEVEL_END : null;
}

// ---- a Coin vs Coin pair that is not live yet (SOL vs HYPE): a "Coming soon" card next to the live ones ----

/** The label on a Coin vs Coin card that is not live yet. No date and no promise. */
export const COMING_SOON = "Coming soon";
/** Pairs shown as a Coming soon card until the deployment file has a market for them: SOL vs HYPE. */
export const COMING_SOON_PAIRS = [{ key: "SOLHYPE", a: "SOL", b: "HYPE" }] as const;
/** The Coming soon pairs to show, given the keys of the live pairs ("ETHBTC"): a pair with a live market is never shown twice. */
export const comingSoonPairs = (liveKeys: readonly string[]) => COMING_SOON_PAIRS.filter((p) => !liveKeys.includes(p.key));
/** What a screen reader hears for the card: "SOL vs HYPE, coming soon". */
export const comingSoonLabel = (a: string, b: string) => `${a} vs ${b}, ${COMING_SOON.toLowerCase()}`;
/** The faded stand-in for the percentage on a Coming soon panel: not a number. */
export const SOON_PLACEHOLDER = "--.--%";
