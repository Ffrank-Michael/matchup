// The "Opening soon" markets of Real World and Local, for the network where their contract does not exist yet (mainnet). Made from the
// list in lib/market-list.ts. There is no contract behind them, so they hold no odds, players, volume or contract address, and nothing
// here can reach a wallet (lib/previews.test.ts checks the pages too).
//
// They never go stale: one with a date is gone when its calls would close, the weekly ones always ask about the next full week, the
// metal and currency ones about the next days when their markets are open, and the coins and the gold token about the next Tuesday, with a target from
// the live price. No React and no network, so it can be tested.
import { at } from "./market-check.ts";
import { COINS, CURRENCIES, MARKET_LIST, METALS, WEEKLY, type Art, type CoinKey, type Icon, type Listed, type OpenDays, type Place, type Topic, type Week } from "./market-list.ts";

const DAY = 86_400;

const utc = (sec: number) => new Date(sec * 1000);

/** The filters of the Real World tab, in this order */
export const WORLD_TOPICS = ["AI", "Music", "Football", "Film", "Internet", "Crypto", "Metals", "Currencies"] as const;
/** The filters of the Local tab */
export const PLACES: readonly Place[] = ["Nigeria", "United States", "United Kingdom"];

export type Versus = { names: readonly [string, string]; icon: Icon; yes?: 0 | 1 };
export type Source = { name: string; url: string };
export type Preview = {
  key: string;
  where: "real-world" | "local";
  country: Place | null;
  topic: Topic;
  art: Art | null;
  /** Two names instead of YES and NO */
  versus: Versus | null;
  /** Short title. `day` is the result day in the visitor's own time zone (coins only). */
  title: (day: string) => string;
  question: string;
  rule: string;
  tie: string | null;
  trouble: string;
  /** "Settled by Chainlink", or "Result from Spotify" */
  short: string;
  sources: readonly Source[];
  closes: number;
  resultTime: number;
  deadline: number;
  coin: CoinKey | null;
  /** The contract reads the price by itself */
  byFeed: boolean;
  /** When the starting price is fixed, and today's price in words (null while it is not known) */
  start: { at: number; now: string | null } | null;
};

/** The first Tuesday 17:00 UTC at least two days away. */
export function nextTuesday(nowSec: number): number {
  const from = nowSec + 2 * DAY;
  const d = utc(from);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 17) / 1000;
  while (t < from || utc(t).getUTCDay() !== 2) t += DAY;
  return t;
}

/** The next full week, Monday to Sunday (UTC), that is at least a day away. */
export function nextWeek(nowSec: number): Week {
  const from = nowSec + DAY;
  let start = Math.ceil(from / DAY) * DAY;
  while (utc(start).getUTCDay() !== 1) start += DAY;
  const [friday, sunday] = [start + 4 * DAY, start + 6 * DAY];
  // read on Tuesday at noon: by then the sources have every day of the week
  const read = start + 8.5 * DAY;
  return {
    from: short(start), to: short(sunday), friday: short(friday), fromLong: longDay(start), toLong: longDay(sunday), fridayLong: longDay(friday),
    endDay: short(start + 7 * DAY), endDayLong: longDay(start + 7 * DAY),
    closes: iso(start - 2 * 3600), start: iso(start), end: iso(start + 7 * DAY), read: iso(read), deadline: iso(read + 14 * DAY),
  };
}
const short = (sec: number) => utc(sec).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).replace("Sept", "Sep");
const iso = (sec: number) => `${utc(sec).toISOString().slice(0, 16)}Z`;

/** Easter Sunday (the usual rule for the Gregorian calendar), as days since 1970 */
function easter(y: number): number {
  const [a, b, c] = [y % 19, Math.floor(y / 100), y % 100];
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1) / 1000 / DAY;
}
/**
 * Is this a normal day for metal and currency markets? Not on a weekend, not from 24 to 28 December or from 31 December to 3 January, and not on a
 * public holiday in the United States or England, when trade is thin or stops early (Chainlink also
 * warns that currency prices can be worse on US bank holidays). Japanese holidays are not left out: the yen trades all over the world. Rather a day too many than one too few.
 */
export function openDay(sec: number): boolean {
  const d = utc(sec);
  const [y, m, date, week] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCDay()];
  if (week === 0 || week === 6) return false;
  if ((m === 12 && ((date >= 24 && date <= 28) || date === 31)) || (m === 1 && date <= 3)) return false;
  const fromEaster = Math.floor(sec / DAY) - easter(y);
  if (fromEaster === -2 || fromEaster === 1) return false;
  // Mondays: Martin Luther King and Presidents' Day, early May, the last one in May and in August, Labor Day, Columbus Day
  if (week === 1 && ((m === 1 && date >= 15 && date <= 21) || (m === 2 && date >= 15 && date <= 21) || (m === 5 && (date <= 7 || date >= 25)) || (m === 8 && date >= 25) || (m === 9 && date <= 7) || (m === 10 && date >= 8 && date <= 14))) return false;
  // Thanksgiving, the fourth Thursday in November, and the day after
  if (m === 11 && ((week === 4 && date >= 22 && date <= 28) || (week === 5 && date >= 23 && date <= 29))) return false;
  // 1 May (the euro's banks), 19 June, 4 July and 11 November, or the weekday beside them when they fall on a weekend
  return ![[5, 1], [6, 19], [7, 4], [11, 11]].some(([hm, hd]) => m === hm && (date === hd || (week === 5 && date === hd - 1) || (week === 1 && date === hd + 1)));
}

/** The days the metal and currency markets ask about, at 17:00 UTC: noon or 1 pm in New York, when both trade all year round. */
export function openDays(nowSec: number): OpenDays {
  const at17 = 17 * 3600;
  const today = Math.floor(nowSec / DAY) * DAY;
  // the week: from its first to its last open day, at least two days apart, starting at least a day from now
  let monday = today - ((utc(today).getUTCDay() + 6) % 7) * DAY;
  let start = 0;
  let end = 0;
  for (; ; monday += 7 * DAY) {
    const open = [0, 1, 2, 3, 4].map((n) => monday + n * DAY + at17).filter(openDay);
    if (open.length < 2) continue;
    [start, end] = [open[0], open[open.length - 1]];
    if (start - nowSec >= DAY && end - start >= 2 * DAY) break;
  }
  // the one day: the coins' Tuesday, or the next open day after it
  let day = nextTuesday(nowSec);
  while (!openDay(day)) day += DAY;
  return {
    from: short(start), to: short(end), fromLong: weekDay(start), toLong: weekDay(end),
    closes: iso(start - 2 * 3600), start: iso(start), end: iso(end), deadline: iso(end + 14 * DAY),
    lateCloses: iso(end - 26 * 3600), lateKnown: iso(end - 25 * 3600),
    day: short(day), dayLong: weekDay(day), dayCloses: iso(day - DAY), dayAt: iso(day), dayDeadline: iso(day + 14 * DAY),
  };
}
const weekDay = (sec: number) => `${utc(sec).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} ${longDay(sec)}`;
const longDay = (sec: number) => utc(sec).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The target of a coin: the live price rounded to a clear number. */
export const targetFor = (price: number, step: number) => Number((Math.max(1, Math.round(price / step)) * step).toFixed(2));
const dollars = (n: number, step: number) => `$${step < 1 ? n.toFixed(2) : n.toLocaleString("en-US")}`;

/** The live numbers the targets are made from: a price per coin, silver (XAG), three currencies, and the USDC supply in dollars */
export type PriceKey = CoinKey | "XAG" | "EUR" | "GBP" | "JPY" | "USDC_SUPPLY";
export type Prices = Partial<Record<PriceKey, number | null>>;
/** The groups a card belongs to: Real World by topic, Local by country */
export const groupOf = (p: Pick<Preview, "where" | "country" | "topic">): string => (p.where === "local" ? p.country! : p.topic);

/** For the turns on the home page: coin prices and other crypto are two kinds, every other topic is one. */
export const kindOf = (p: Pick<Preview, "key" | "topic" | "coin">): string => (p.topic === "Crypto" && (p.coin || p.key === "eth-or-sol") ? "Coin prices" : p.topic);
/** Asks about the price of a coin, a metal, a currency or a share: never two of these side by side on the home page. */
export const isPrice = (p: Pick<Preview, "key" | "topic" | "coin">): boolean => p.coin !== null || p.topic === "Metals" || p.topic === "Currencies" || p.key === "eth-or-sol" || p.key === "anthropic-shares";

function fromList(m: Listed, prices: Prices = {}): Preview {
  const versus = typeof m.picture === "object" ? m.picture : null;
  return {
    key: m.key, where: m.where, country: m.country, topic: m.topic, art: versus ? null : (m.picture as Art), versus,
    title: () => m.title, question: m.question, rule: m.rule, tie: m.tie, trouble: m.trouble, short: m.short,
    sources: m.alsoRead ? [m.source, m.alsoRead] : [m.source],
    closes: at(m.closes), resultTime: at(m.result), deadline: at(m.deadline), coin: null, byFeed: m.short === "Settled by Chainlink",
    start: m.start ? { at: at(m.start.opens), now: prices[m.start.feed] ? m.start.say(prices[m.start.feed]!) : null } : null,
  };
}
const DATED = MARKET_LIST.map((m) => fromList(m));

/** A coin without a live price yet is left out rather than shown with a guessed target. */
function coinPreview(c: (typeof COINS)[number], nowSec: number, prices: Prices): Preview | null {
  const price = prices[c.coin];
  if (!price) return null;
  const tuesday = nextTuesday(nowSec);
  const target = dollars(targetFor(price, c.step), c.step);
  return {
    key: c.key, where: "real-world", country: null, topic: c.topic, art: c.art, versus: null, coin: c.coin, byFeed: true, start: null,
    title: (day) => `${c.name} at ${target} or higher on ${day}?`,
    question: `Will ${c.name} be at or above ${target} on ${longDay(tuesday)} at 17:00 UTC?`,
    rule: `The last Chainlink ${c.coin}/USD price on Arc at or before that time decides. At the target or above is YES, below it is NO.${c.note ? ` ${c.note}` : ""}`,
    tie: null,
    trouble: "If that price is more than 25 hours old, there is no result and everyone gets their stake back.",
    short: "Settled by Chainlink",
    sources: [{ name: `Chainlink ${c.coin}/USD on Arc`, url: "https://docs.chain.link/data-feeds/price-feeds/addresses?network=arc" }],
    closes: tuesday - DAY, resultTime: tuesday, deadline: tuesday + 3 * DAY,
  };
}

/** Every address a preview page can have. */
export const PREVIEW_KEYS: readonly string[] = [...COINS.map((c) => c.key), ...WEEKLY.map((w) => w.key), ...METALS.map((m) => m.key), ...CURRENCIES.map((c) => c.key), ...MARKET_LIST.map((m) => m.key)];
export const isPreviewKey = (key: string) => PREVIEW_KEYS.includes(key);
export const isCoinKey = (key: string) => COINS.some((c) => c.key === key);

/** Every market that can still open: Real World by result time, Local by closing time, soonest first. `prices` are the live prices the coin targets are made from. */
export function previewsNow(nowSec: number, prices: Prices): Preview[] {
  const week = nextWeek(nowSec);
  const usdc = prices.USDC_SUPPLY || null;
  // like a coin without a price: no supply yet, no guessed target
  const weekly = WEEKLY.filter((w) => w.key !== "usdc-supply" || usdc).map((w) => fromList(w.make(week, usdc)));
  const days = openDays(nowSec);
  const silver = prices.XAG || null;
  const metals = METALS.filter((m) => m.key !== "silver" || silver).map((m) => fromList(m.make(days, silver)));
  const currencies = CURRENCIES.map((c) => fromList(c.make(days), prices));
  const when = (p: Preview) => (p.where === "local" ? p.closes : p.resultTime);
  return [...COINS.map((c) => coinPreview(c, nowSec, prices)), ...weekly, ...metals, ...currencies, ...DATED]
    .filter((p): p is Preview => p !== null && p.closes > nowSec)
    .sort((a, b) => when(a) - when(b));
}

/** A market with a date, whatever the time is now: the page can be built ahead with its text. */
export const listedPreview = (key: string): Preview | null => DATED.find((p) => p.key === key) ?? null;
/** null once its calls would have closed (or it has no price yet). */
export function previewByKey(key: string, nowSec: number, prices: Prices): Preview | null {
  return previewsNow(nowSec, prices).find((p) => p.key === key) ?? null;
}
