// The "Opening soon" previews of the Real World and Local markets, for the network where their contract does not exist yet (mainnet).
// Each says what will be asked, what decides it and when. There is no contract behind them, so they hold no odds, players, volume or
// address, and nothing here can reach a wallet (lib/previews.test.ts checks the pages too).
//
// They never go stale:
//   rolling  coin targets come from today's live price and next Tuesday; the others from the calendar (this month, next Friday)
//   dated    official release days, each read on its own page (runner/deskCalendar.mjs has the sources). Gone once the day has passed.
// No React and no network, so it can be tested.
import type { ArtKey, Country, EventTopic } from "./events.ts";

const DAY = 86_400;
const at = (iso: string) => Date.parse(iso) / 1000;
const utc = (sec: number) => new Date(sec * 1000);

export type Preview = {
  key: string;
  where: "real-world" | "local";
  country: Country | null;
  topic: EventTopic;
  art: ArtKey;
  /** Short title. `day` is the result day in the visitor's own time zone. */
  title: (day: string) => string;
  /** The full question and what decides it, in one or two plain sentences each */
  question: string;
  settled: string;
  resultTime: number;
  /** The coin whose live price belongs next to the question */
  coin: "BTC" | "ETH" | "SOL" | null;
};

const COINS = [
  { coin: "BTC", key: "bitcoin", name: "Bitcoin", step: 500 },
  { coin: "ETH", key: "ethereum", name: "Ethereum", step: 25 },
  { coin: "SOL", key: "solana", name: "Solana", step: 1 },
] as const;

/** The first Tuesday 17:00 UTC at least two days away. */
export function nextTuesday(nowSec: number): number {
  const from = nowSec + 2 * DAY;
  const d = utc(from);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 17) / 1000;
  while (t < from || utc(t).getUTCDay() !== 2) t += DAY;
  return t;
}
/** The first Friday 16:00 UTC (5 PM in Nigeria) at least two days away. */
export function nextFriday(nowSec: number): number {
  const from = nowSec + 2 * DAY;
  const d = utc(from);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 16) / 1000;
  while (t < from || utc(t).getUTCDay() !== 5) t += DAY;
  return t;
}
/** 17:00 UTC on the last day of this month, or of the next one when fewer than five days are left. */
export function monthEnd(nowSec: number): number {
  const d = utc(nowSec);
  const last = (add: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1 + add, 0, 17) / 1000;
  return last(0) - nowSec >= 5 * DAY ? last(0) : last(1);
}
const longDay = (sec: number) => utc(sec).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The target of a coin preview: the live price rounded to a clear number. */
export const targetFor = (price: number, step: number) => Math.max(step, Math.round(price / step) * step);

type Dated = Omit<Preview, "title" | "resultTime"> & { title: string; result: string };
/** Official release days. When one has passed it is hidden, and the rolling ones stay. */
const DATED: readonly Dated[] = [
  {
    key: "us-jobs", where: "local", country: "United States", topic: "Economy", art: "united-states", coin: null, result: "2027-01-08T13:30:00Z",
    title: "US unemployment exactly 4.0% for December?",
    question: "Will the US unemployment rate for December 2026 be exactly 4.0%?",
    settled: "The rate printed in the first Employment Situation news release of the US Bureau of Labor Statistics (bls.gov) for that month. 4.0% is YES, any other number is NO.",
  },
  {
    key: "us-inflation", where: "real-world", country: "United States", topic: "Economy", art: "economy", coin: null, result: "2027-01-13T13:30:00Z",
    title: "US inflation exactly 3.3% for December?",
    question: "Will US yearly inflation (CPI) for December 2026 be exactly 3.3%?",
    settled: "The 12-month change printed in the first CPI news release of the US Bureau of Labor Statistics (bls.gov) for that month. 3.3% is YES, any other number is NO.",
  },
  {
    key: "nigeria-election", where: "local", country: "Nigeria", topic: "News", art: "nigeria", coin: null, result: "2027-01-17T23:00:00Z",
    title: "Bola Tinubu wins Nigeria's 2027 election?",
    question: "Will INEC declare Bola Tinubu the winner of Nigeria's 2027 presidential election?",
    settled: "Only the official declaration of Nigeria's Independent National Electoral Commission (inecnigeria.org) counts, not media projections or partial results.",
  },
  {
    key: "fed-rate", where: "real-world", country: "United States", topic: "Economy", art: "united-states", coin: null, result: "2027-01-27T19:00:00Z",
    title: "Fed raises its top rate to 4.50% in January?",
    question: "Will the Fed raise the top of its interest rate range to 4.50% at its January 2027 meeting?",
    settled: "The upper limit in the statement the US Federal Reserve (federalreserve.gov) publishes after its meeting of 26 and 27 January 2027. 4.50% is YES, any other number is NO.",
  },
  {
    key: "ecb-rate", where: "real-world", country: null, topic: "Economy", art: "economy", coin: null, result: "2027-02-04T13:15:00Z",
    title: "European Central Bank keeps its rate in February?",
    question: "Will the European Central Bank keep its deposit rate unchanged at its February 2027 meeting?",
    settled: "The deposit rate in the decision the European Central Bank (ecb.europa.eu) publishes after the meeting. The same rate as before is YES, any change is NO.",
  },
  {
    key: "nigeria-rate", where: "local", country: "Nigeria", topic: "Economy", art: "nigeria", coin: null, result: "2027-02-23T12:00:00Z",
    title: "Nigeria's central bank lowers its rate in February?",
    question: "Will the Central Bank of Nigeria lower its main interest rate at its February 2027 meeting?",
    settled: "The Monetary Policy Rate in the communique the Central Bank of Nigeria (cbn.gov.ng) publishes after its meeting. Lower than before is YES, the same or higher is NO.",
  },
];

/** Every address a preview page can have. */
export const PREVIEW_KEYS: readonly string[] = [...COINS.map((c) => c.key), "ai-model", "naira", "us-10-year", ...DATED.map((d) => d.key)];

export type Prices = Partial<Record<"BTC" | "ETH" | "SOL", number | null>>;
const REAL_WORLD_MAX = 6;
const LOCAL_MAX = 3;

/** Every preview whose day has not passed. A coin without a live price yet is left out rather than shown with a guessed target. */
function everyPreview(nowSec: number, prices: Prices): Preview[] {
  const tuesday = nextTuesday(nowSec);
  const coins = COINS.flatMap((c): Preview[] => {
    const price = prices[c.coin];
    if (!price) return [];
    const target = `$${targetFor(price, c.step).toLocaleString("en-US")}`;
    return [{
      key: c.key, where: "real-world", country: null, topic: "Crypto", art: c.key, coin: c.coin, resultTime: tuesday,
      title: (day) => `${c.name} at ${target} or higher on ${day}?`,
      question: `Will ${c.name} be at or above ${target} on ${longDay(tuesday)} at 17:00 UTC?`,
      settled: `The last Chainlink ${c.coin}/USD price on Arc at or before that time decides. At the target or above is YES, below it is NO.`,
    }];
  });
  const end = monthEnd(nowSec);
  const friday = nextFriday(nowSec);
  const rolling: Preview[] = [
    ...coins,
    {
      key: "ai-model", where: "real-world", country: null, topic: "AI", art: "ai", coin: null, resultTime: end,
      title: (day) => `OpenAI has the #1 AI model on ${day}?`,
      question: `Will OpenAI have the #1 AI model on the Arena text leaderboard on ${longDay(end)} at 17:00 UTC?`,
      settled: "The first place of the Arena text leaderboard (arena.ai) at that time. A model by OpenAI is YES, any other company is NO.",
    },
    {
      key: "naira", where: "local", country: "Nigeria", topic: "Economy", art: "nigeria", coin: null, resultTime: friday,
      title: (day) => `Dollar costs more naira on ${day} than a week before?`,
      question: `Will the official price of one US dollar in naira on ${longDay(friday)} be higher than on ${longDay(friday - 7 * DAY)}?`,
      settled: "The official rate of the Central Bank of Nigeria (cbn.gov.ng) for both days. On a day without a rate, the last one before it counts. Higher is YES, the same or lower is NO.",
    },
    {
      key: "us-10-year", where: "local", country: "United States", topic: "Economy", art: "united-states", coin: null, resultTime: end,
      title: (day) => `US 10-year interest rate higher on ${day} than a week before?`,
      question: `Will the US 10-year Treasury rate for ${longDay(end)} be higher than for ${longDay(end - 7 * DAY)}?`,
      settled: "The daily par yield curve of the US Treasury (treasury.gov) for both days. On a day without a rate, the last one before it counts. Higher is YES, the same or lower is NO.",
    },
  ];
  const dated = DATED.map(({ title, result, ...d }): Preview => ({ ...d, title: () => title, resultTime: at(result) }));
  return [...rolling, ...dated].filter((p) => p.resultTime > nowSec);
}

/**
 * The previews to show now, soonest result first in each group: 4 to 6 Real World and 2 to 3 Local. `prices` are the live prices the
 * coin targets are made from.
 */
export function previewsNow(nowSec: number, prices: Prices): Preview[] {
  const all = everyPreview(nowSec, prices);
  const soonest = (a: Preview, b: Preview) => a.resultTime - b.resultTime;

  const world = [...all.filter((p) => p.where === "real-world" && (p.coin || p.key === "ai-model")), ...all.filter((p) => p.where === "real-world" && !p.coin && p.key !== "ai-model").sort(soonest)].slice(0, REAL_WORLD_MAX);
  // Local: both countries always have one, and the official release days come before our own rolling questions
  const local = (["Nigeria", "United States"] as const).flatMap((c) => {
    const here = all.filter((p) => p.where === "local" && p.country === c);
    const rolls = (p: Preview) => p.key === "naira" || p.key === "us-10-year";
    return here.sort((a, b) => Number(rolls(a)) - Number(rolls(b)) || soonest(a, b)).slice(0, c === "Nigeria" ? LOCAL_MAX - 1 : 1);
  });
  return [...world.sort(soonest), ...local.sort(soonest)];
}

/** A preview by its address, also when it is not one of the cards shown now. null once its day has passed (or it has no price yet). */
export const previewByKey = (key: string, nowSec: number, prices: Prices) => everyPreview(nowSec, prices).find((p) => p.key === key) ?? null;
export const isPreviewKey = (key: string) => PREVIEW_KEYS.includes(key);
