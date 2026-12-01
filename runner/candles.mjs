// Closed 1-minute candles for the chart reader, from Bitfinex's free public API (no key).
//   GET https://api-pub.bitfinex.com/v2/candles/trade:1m:tBTCUSD/hist?limit=24  ->  [[time_ms, open, close, high, low, volume], ...]  newest first
// 120 candles are kept (a 1-hour round gets 120; shorter rounds get fewer, see agents/ai.mjs). `force` skips the cache.
// Only candles that have finished count: the minute that is still running is dropped. Answers are reused for ttlMs, so
// the three coins cost about six requests a minute. If Bitfinex fails this THROWS and the runner gives the agent no
// candles; the chart reader then skips the round. It never makes numbers up.
import { SYMBOLS } from './exchangePrices.mjs';
import { isRatioPair, legsOf } from './pairs.mjs';

/**
 * Bitfinex symbols for CANDLES (the agents' charts): the price symbols plus HYPE. HYPE is deliberately NOT in SYMBOLS (runner/
 * exchangePrices.mjs): it has no single-exchange price, only the multi-exchange rule. A chart is guidance, not a price.
 */
export const CANDLE_SYMBOLS = { ...SYMBOLS, 'HYPE/USD': 'tHYPE:USD' };

/**
 * Quiet coins whose last trade is carried into the minutes with no trade, for at most this many seconds, when they are the second
 * coin of a pair (HYPE in SOL vs HYPE): Bitfinex HYPE trades only a few times an hour, so "minutes in which both coins traded"
 * would leave almost no SOL/HYPE candles. A quiet minute's price is simply the last trade; nothing is invented beyond that.
 */
export const CARRY_FORWARD_SECONDS = { 'HYPE/USD': 30 * 60 };

/**
 * Ratio candles (top / bottom, e.g. ETH/USD / BTC/USD) for the minutes in which BOTH coins traded. Open and close are exact
 * (top open / bottom open, top close / bottom close). A minute's true high and low of the ratio are not known from two separate
 * candles (the two highs need not happen at the same moment), so high and low are only the larger and smaller of open and
 * close: a candle with no wicks, never an invented extreme.
 */
export function ratioCandles(top, bottom, { carryBottomSeconds = 0 } = {}) {
  const byTime = new Map(bottom.map((c) => [c.time, c]));
  const sorted = carryBottomSeconds > 0 ? [...bottom].sort((x, y) => x.time - y.time) : [];
  let i = -1; // the last bottom candle at or before the top candle's minute (top is oldest first)
  const out = [];
  for (const t of top) {
    let b = byTime.get(t.time);
    if (!b && carryBottomSeconds > 0) {
      // a quiet bottom minute: its price is the last trade before it, if that trade is recent enough (a flat candle at that close)
      while (i + 1 < sorted.length && sorted[i + 1].time <= t.time) i++;
      const last = sorted[i];
      if (last && t.time - last.time <= carryBottomSeconds) b = { time: t.time, open: last.close, close: last.close };
    }
    if (!b || !(b.open > 0) || !(b.close > 0)) continue;
    const open = t.open / b.open;
    const close = t.close / b.close;
    out.push({ time: t.time, open, close, high: Math.max(open, close), low: Math.min(open, close) });
  }
  return out;
}

const BASE = 'https://api-pub.bitfinex.com/v2/candles';
const MINUTE_MS = 60_000;

export function createCandles({ fetchFn = fetch, nowMs = Date.now, ttlMs = 30_000, count = 120 } = {}) {
  const cache = {}; // pair -> { at, candles }

  /**
   * The last `count` finished 1-minute candles of a coin ("BTC/USD"), oldest first: [{ time, open, close, high, low }].
   * A coin-vs-coin pair ("ETH/BTC") gets ratio candles made from the two coins' own candles (see ratioCandles).
   */
  async function get(pair, { force = false } = {}) {
    if (isRatioPair(pair)) {
      const [top, bottom] = legsOf(pair);
      return ratioCandles(await get(top, { force }), await get(bottom, { force }), { carryBottomSeconds: CARRY_FORWARD_SECONDS[bottom] ?? 0 });
    }
    const hit = cache[pair];
    if (!force && hit && nowMs() - hit.at < ttlMs) return hit.candles;
    const symbol = CANDLE_SYMBOLS[pair];
    if (!symbol) throw new Error(`no candle source for market ${pair}`);
    const res = await fetchFn(`${BASE}/trade:1m:${symbol}/hist?limit=${count + 4}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Bitfinex answered HTTP ${res.status} for ${symbol} candles`);
    const data = await res.json();
    if (!Array.isArray(data) || data.some((c) => !Array.isArray(c))) throw new Error(`Bitfinex gave no usable candles for ${symbol}`);
    const now = nowMs();
    const candles = data
      .filter((c) => Number.isFinite(c[0]) && c[0] + MINUTE_MS <= now && c[1] > 0 && c[2] > 0)
      .sort((a, b) => a[0] - b[0])
      .slice(-count)
      .map((c) => ({ time: Math.floor(c[0] / 1000), open: c[1], close: c[2], high: c[3], low: c[4] }));
    cache[pair] = { at: now, candles };
    return candles;
  }

  /** Candles for several coins at once; a coin that fails is simply left out. */
  async function getAll(pairs) {
    const out = {};
    await Promise.all([...new Set(pairs)].map(async (p) => { try { out[p] = await get(p); } catch { /* no candles: that coin's chart reader skips */ } }));
    return out;
  }

  return { get, getAll };
}
