// The "Opening soon" markets of Real World and Local, for the network where their contract does not exist yet (mainnet). Made from the
// list in lib/market-list.ts. There is no contract behind them, so they hold no odds, players, volume or contract address, and nothing
// here can reach a wallet (lib/previews.test.ts checks the pages too).
//
// They never go stale: one with a date is gone when its calls would close, and the coins and gold always ask about the next Tuesday,
// with a target from the live price. No React and no network, so it can be tested.
import { at } from "./market-check.ts";
import { COINS, HOME_ORDER, MARKET_LIST, type Art, type CoinKey, type Icon, type Listed, type Place, type Topic } from "./market-list.ts";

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
  topic: Topic | "Crypto" | "Gold";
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
const longDay = (sec: number) => utc(sec).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The target of a coin: the live price rounded to a clear number. */
export const targetFor = (price: number, step: number) => Number((Math.max(1, Math.round(price / step)) * step).toFixed(2));
const dollars = (n: number, step: number) => `$${step < 1 ? n.toFixed(2) : n.toLocaleString("en-US")}`;

export type Prices = Partial<Record<CoinKey, number | null>>;
/** The groups a card belongs to: Real World by topic, Local by country */
export const groupOf = (p: Pick<Preview, "where" | "country" | "topic">): string => (p.where === "local" ? p.country! : p.topic);

/** The order in which they take turns on the home page (HOME_ORDER). Keeps "soonest first" inside each step. */
export function homeOrder<T extends Pick<Preview, "key" | "country">>(list: readonly T[]): T[] {
  const { first, last } = HOME_ORDER;
  const place = (p: T) =>
    first.includes(p.key) ? first.indexOf(p.key) : last.includes(p.key) ? first.length + 2 + last.indexOf(p.key) : first.length + (p.country === null || p.country === "Nigeria" ? 0 : 1);
  return [...list].sort((a, b) => place(a) - place(b));
}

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
export const PREVIEW_KEYS: readonly string[] = [...COINS.map((c) => c.key), ...MARKET_LIST.map((m) => m.key)];
export const isPreviewKey = (key: string) => PREVIEW_KEYS.includes(key);
export const isCoinKey = (key: string) => COINS.some((c) => c.key === key);

/** Every market that can still open, soonest result first. `prices` are the live prices the coin targets are made from. */
export function previewsNow(nowSec: number, prices: Prices): Preview[] {
  return [...COINS.map((c) => coinPreview(c, nowSec, prices)), ...DATED]
    .filter((p): p is Preview => p !== null && p.closes > nowSec)
    .sort((a, b) => a.resultTime - b.resultTime);
}

/** A market with a date, whatever the time is now: the page can be built ahead with its text. */
export const listedPreview = (key: string): Preview | null => DATED.find((p) => p.key === key) ?? null;
/** null once its calls would have closed (or it has no price yet). */
export function previewByKey(key: string, nowSec: number, prices: Prices): Preview | null {
  return previewsNow(nowSec, prices).find((p) => p.key === key) ?? null;
}
