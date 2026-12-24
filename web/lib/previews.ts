// The "Opening soon" markets of Real World and Local, for the network where their contract does not exist yet (mainnet). Made from the
// list in lib/market-list.ts. There is no contract behind them, so they hold no odds, players, volume or contract address, and nothing
// here can reach a wallet (lib/previews.test.ts checks the pages too).
//
// They never go stale: one with a date is gone when its calls would close, the weekly ones always ask about the next full week, and the
// coins and gold about the next Tuesday, with a target from the live price. No React and no network, so it can be tested.
import { at } from "./market-check.ts";
import { COINS, MARKET_LIST, WEEKLY, type Art, type CoinKey, type Icon, type Listed, type Place, type Topic, type Week } from "./market-list.ts";

const DAY = 86_400;

const utc = (sec: number) => new Date(sec * 1000);

/** The filters of the Real World tab, in this order */
export const WORLD_TOPICS = ["AI", "Music", "Football", "Film", "Internet", "Crypto", "Gold"] as const;
/** The filters of the Local tab */
export const PLACES: readonly Place[] = ["Nigeria", "United States", "United Kingdom"];

export type Versus = { names: readonly [string, string]; icon: Icon };
export type Source = { name: string; url: string };
export type Preview = {
  key: string;
  where: "real-world" | "local";
  country: Place | null;
  topic: Topic | "Gold";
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
  const short = (sec: number) => utc(sec).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).replace("Sept", "Sep");
  const iso = (sec: number) => `${utc(sec).toISOString().slice(0, 16)}Z`;
  const [friday, sunday] = [start + 4 * DAY, start + 6 * DAY];
  // read on Tuesday at noon: by then the sources have every day of the week
  const read = start + 8.5 * DAY;
  return {
    from: short(start), to: short(sunday), friday: short(friday), fromLong: longDay(start), toLong: longDay(sunday), fridayLong: longDay(friday),
    endDay: short(start + 7 * DAY), endDayLong: longDay(start + 7 * DAY),
    closes: iso(start - 2 * 3600), start: iso(start), end: iso(start + 7 * DAY), read: iso(read), deadline: iso(read + 14 * DAY),
  };
}
const longDay = (sec: number) => utc(sec).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The target of a coin: the live price rounded to a clear number. */
export const targetFor = (price: number, step: number) => Number((Math.max(1, Math.round(price / step)) * step).toFixed(2));
const dollars = (n: number, step: number) => `$${step < 1 ? n.toFixed(2) : n.toLocaleString("en-US")}`;

/** The live numbers the targets are made from: a price per coin, and the USDC supply in dollars */
export type Prices = Partial<Record<CoinKey | "USDC_SUPPLY", number | null>>;
/** The groups a card belongs to: Real World by topic, Local by country */
export const groupOf = (p: Pick<Preview, "where" | "country" | "topic">): string => (p.where === "local" ? p.country! : p.topic);

/** For the turns on the home page: coin prices and other crypto are two kinds, every other topic is one. */
export const kindOf = (p: Pick<Preview, "key" | "topic" | "coin">): string => (p.topic === "Crypto" && (p.coin || p.key === "eth-or-sol") ? "Coin prices" : p.topic);

function fromList(m: Listed): Preview {
  const versus = typeof m.picture === "object" ? m.picture : null;
  return {
    key: m.key, where: m.where, country: m.country, topic: m.topic, art: versus ? null : (m.picture as Art), versus,
    title: () => m.title, question: m.question, rule: m.rule, tie: m.tie, trouble: m.trouble, short: m.short,
    sources: m.alsoRead ? [m.source, m.alsoRead] : [m.source],
    closes: at(m.closes), resultTime: at(m.result), deadline: at(m.deadline), coin: null,
  };
}
const DATED = MARKET_LIST.map(fromList);

/** A coin without a live price yet is left out rather than shown with a guessed target. */
function coinPreview(c: (typeof COINS)[number], nowSec: number, prices: Prices): Preview | null {
  const price = prices[c.coin];
  if (!price) return null;
  const tuesday = nextTuesday(nowSec);
  const target = dollars(targetFor(price, c.step), c.step);
  return {
    key: c.key, where: "real-world", country: null, topic: c.topic, art: c.art, versus: null, coin: c.coin,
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
export const PREVIEW_KEYS: readonly string[] = [...COINS.map((c) => c.key), ...WEEKLY.map((w) => w.key), ...MARKET_LIST.map((m) => m.key)];
export const isPreviewKey = (key: string) => PREVIEW_KEYS.includes(key);
export const isCoinKey = (key: string) => COINS.some((c) => c.key === key);

/** Every market that can still open: Real World by result time, Local by closing time, soonest first. `prices` are the live prices the coin targets are made from. */
export function previewsNow(nowSec: number, prices: Prices): Preview[] {
  const week = nextWeek(nowSec);
  const usdc = prices.USDC_SUPPLY || null;
  // like a coin without a price: no supply yet, no guessed target
  const weekly = WEEKLY.filter((w) => w.key !== "usdc-supply" || usdc).map((w) => fromList(w.make(week, usdc)));
  const when = (p: Preview) => (p.where === "local" ? p.closes : p.resultTime);
  return [...COINS.map((c) => coinPreview(c, nowSec, prices)), ...weekly, ...DATED]
    .filter((p): p is Preview => p !== null && p.closes > nowSec)
    .sort((a, b) => when(a) - when(b));
}

/** A market with a date, whatever the time is now: the page can be built ahead with its text. */
export const listedPreview = (key: string): Preview | null => DATED.find((p) => p.key === key) ?? null;
/** null once its calls would have closed (or it has no price yet). */
export function previewByKey(key: string, nowSec: number, prices: Prices): Preview | null {
  return previewsNow(nowSec, prices).find((p) => p.key === key) ?? null;
}
