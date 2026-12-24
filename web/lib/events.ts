// The Real World and Local markets (the EventMarket contract): what they are called, where they are shown, what state they are in
// and what a call pays. No React and no network, so it can be tested. Plain words, no em dashes.

export type EventTopic = "Crypto" | "AI" | "Economy" | "News";
/** The contract's topic numbers, in order. */
export const TOPICS: readonly EventTopic[] = ["Crypto", "AI", "Economy", "News"];

export const COUNTRIES = ["Nigeria", "United States", "United Kingdom"] as const;
export type Country = (typeof COUNTRIES)[number];

/** The contract's status numbers, in order. */
export const STATUSES = ["open", "proposed", "challenged", "yes", "no", "refunded"] as const;
export type EventStatus = (typeof STATUSES)[number];

export type EventInfo = {
  id: number;
  question: string;
  rules: string;
  source: string;
  topic: EventTopic;
  /** true: a price feed decides. false: a resolver posts the result, then players have 24 hours to challenge it. */
  byFeed: boolean;
  lockTime: number;
  resultTime: number;
  deadline: number;
  maxStake: bigint;
  /** The market's b in the contract's formula (lib/event-odds.ts): how slowly the chance moves */
  liquidity: bigint;
};

/** What the page knows about a market beyond its texts, read every few seconds. yes: the YES chance, 0 to 1. */
export type EventLive = { status: EventStatus; yes: number };

const TEST_PRICES = "[TEST PRICES] ";
const REHEARSAL = "[REHEARSAL] ";

/** The first five markets were made before the "Place:" line existed. By id in the first testnet contract. */
export const FIRST_CONTRACT = "0x50269c4f947b46b4177b18848a9e3d13c2a7a2b9";
const FIRST_PLACES: Readonly<Record<number, Country>> = { 6: "United States", 7: "Nigeria" };

/** The question without its technical labels: the page shows those as tags. */
export const plainQuestion = (question: string) => question.replace(REHEARSAL, "").replace(TEST_PRICES, "");
export const usesTestPrices = (e: Pick<EventInfo, "question">) => e.question.includes(TEST_PRICES.trim());
/** Our own rehearsals: never listed on the tabs. They still show in Your calls for a wallet that called them. */
export const isRehearsal = (e: Pick<EventInfo, "question">) => e.question.startsWith(REHEARSAL.trim());

/** The country a market belongs to: the last line of its on-chain rules says "Place: Nigeria." */
export function countryOf(e: Pick<EventInfo, "id" | "rules">, contract: string | null): Country | null {
  const said = /\bPlace: ([A-Za-z ]+)\.\s*$/.exec(e.rules)?.[1];
  if (said) return COUNTRIES.find((c) => c === said) ?? null;
  return contract?.toLowerCase() === FIRST_CONTRACT ? (FIRST_PLACES[e.id] ?? null) : null;
}

/**
 * Where a market is listed. A country's own news (an election) is only in Local. A country's economy, AI or crypto market (US
 * inflation) is in both, because it matters everywhere.
 */
export function placesOf(e: EventInfo, contract: string | null): { world: boolean; country: Country | null } {
  if (isRehearsal(e)) return { world: false, country: null };
  const country = countryOf(e, contract);
  return { world: country === null || e.topic !== "News", country };
}

export type Phase = "open" | "waiting" | "posted" | "challenged" | "yes" | "no" | "refunded";

/** What a market is doing now. The contract says "open" until a result is posted, also after calls have closed. */
export function phaseOf(status: EventStatus, lockTime: number, nowSec: number): Phase {
  if (status === "open") return nowSec < lockTime ? "open" : "waiting";
  if (status === "proposed") return "posted";
  return status;
}
/** Finished: moves to Past results. */
export const isFinished = (p: Phase) => p === "yes" || p === "no" || p === "refunded";

export const PHASE_TEXT: Record<Phase, string> = {
  open: "Open",
  waiting: "Waiting for result",
  posted: "Result posted, 24 hour check",
  challenged: "Result challenged, being checked",
  yes: "Result: YES",
  no: "Result: NO",
  refunded: "Refunded",
};

/** How a wallet's own call stands, for Your calls. */
export function myResult(phase: Phase, yes: boolean): { kind: "won" | "lost" | "refunded" | null; text: string } {
  if (phase === "refunded") return { kind: "refunded", text: "Refunded" };
  if (phase === "yes" || phase === "no") return (phase === "yes") === yes ? { kind: "won", text: "Won" } : { kind: "lost", text: "Lost" };
  return { kind: null, text: phase === "open" ? "Open" : PHASE_TEXT[phase] };
}

/** Whole percents that always add up to 100. */
export function chances(yes: number): { yes: number; no: number } {
  const y = Math.min(99, Math.max(1, Math.round(yes * 100)));
  return { yes: y, no: 100 - y };
}

// ---- the call panel ----

export const MIN_CALL = 500_000n; // 0.50 USDC, fixed in the contract
/** A call is cancelled when it would get this many percent fewer shares than shown, because others called first. Always the same. */
export const MOVE_LIMIT = 2;
export const MOVED_TEXT = "If the odds move too much before your call lands, it is cancelled and you keep your money.";
const FEE_BPS = 200n;

/** The contract's fee: 2% of the profit, rounded up. */
export const feeOn = (stake: bigint, shares: bigint) => (shares <= stake ? 0n : ((shares - stake) * FEE_BPS + 9_999n) / 10_000n);
/** What a wallet gets if it is right: one USDC per share, minus the fee. */
export const payoutFor = (stake: bigint, shares: bigint) => shares - feeOn(stake, shares);
/** The fewest shares to accept: the call is refused below this. */
export const minSharesFor = (shares: bigint, movePercent: number = MOVE_LIMIT) => (shares * BigInt(10_000 - Math.round(movePercent * 100))) / 10_000n;

const two = (raw: bigint) => (Number(raw) / 1e6).toFixed(2);

/** The amount typed, as micro-USDC, or the reason it cannot be called. */
export function readAmount(text: string, maxStake: bigint, already: bigint): { raw: bigint; problem: null } | { raw: null; problem: string } {
  if (!/^\d+(\.\d{0,6})?$|^\.\d{1,6}$/.test(text)) return { raw: null, problem: "Enter an amount." };
  const [whole, frac = ""] = text.split(".");
  const raw = BigInt(whole || "0") * 1_000_000n + BigInt(frac.padEnd(6, "0"));
  const left = maxStake > already ? maxStake - already : 0n;
  if (left < MIN_CALL) return { raw: null, problem: `You have reached the limit of ${two(maxStake)} USDC in this market.` };
  if (raw < MIN_CALL) return { raw: null, problem: `The smallest call is ${two(MIN_CALL)} USDC.` };
  if (raw > left) return { raw: null, problem: already > 0n ? `You can add at most ${two(left)} USDC here.` : `The most you can call here is ${two(maxStake)} USDC.` };
  return { raw, problem: null };
}

// ---- words ----

/** "29 Dec 2026, 18:00", in the visitor's own clock (only in the browser). */
export const localDate = (sec: number, timeZone?: string) =>
  new Date(sec * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone });

/** Who decides the result, in one or two short sentences. The time is shown once, at the top of the page, so it is not repeated here. */
export function whoDecides(e: Pick<EventInfo, "byFeed" | "question" | "source">): string {
  if (e.byFeed) return usesTestPrices(e) ? "A test price decides, filled in by Matchup by hand." : "The Chainlink price decides.";
  return `Matchup posts the result from ${sourceName(e.source)}. Players then have 24 hours to challenge it.`;
}

/** "bls.gov" */
export function sourceName(source: string): string {
  try {
    return new URL(source).hostname.replace(/^www\./, "");
  } catch {
    return "the official source";
  }
}

/** Only web links from the chain become links on the page. */
export const safeLink = (link: string) => (/^https:\/\/[^\s]+$/.test(link) ? link : null);

export type ArtKey = "bitcoin" | "ethereum" | "solana" | "ai" | "economy" | "news" | "nigeria" | "united-states";
/** The picture of a market: our own drawings in public/art. */
export function artOf(e: Pick<EventInfo, "topic" | "question">, country: Country | null): ArtKey {
  if (e.topic === "Crypto") return /\bethereum\b|\bETH\b/i.test(e.question) ? "ethereum" : /\bsolana\b|\bSOL\b/i.test(e.question) ? "solana" : "bitcoin";
  if (e.topic === "AI") return "ai";
  if (e.topic === "Economy") return "economy";
  return country === "Nigeria" ? "nigeria" : country === "United States" ? "united-states" : "news";
}
