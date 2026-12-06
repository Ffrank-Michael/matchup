// The multi-exchange price rule for one coin in one window (SOL vs HYPE plan, step 3). Pure: no network, no clock.
//
//   multiMedian(results, fromSec, toSec, rule) -> { ok: true, usd, ... } | { ok: false, final, reason, ... }
//
// results: one entry per exchange, as runner/exchanges.mjs readTrades() gives it: { trades, complete } | { notListed } | { error }.
// rule:    { minPerExchange, minExchanges, outlierBps, twoExchangeBps? }   (the runner's values: PROPOSED_LEG in runner/exchangePrices.mjs)
//
// The rule, in order:
//   1. Per exchange: its trades with fromSec <= time < toSec (the runner's window rule). It COUNTS only when it answered in full
//      (not capped: complete !== false) and has at least minPerExchange trades. Its price is the median of those trades.
//      An exchange that does not list the pair, failed, was capped or has too few trades is left out, and the result says why.
//   2. At least minExchanges exchanges must count.
//   3. Outliers: the reference is the median of the counting exchanges' medians. An exchange whose median is MORE than outlierBps
//      from the reference is dropped (exactly outlierBps is kept).
//   4. The exchanges left must still be at least minExchanges, and within outlierBps of each other (highest minus lowest, over the
//      price): with two exchanges, "each within X of their middle" would otherwise let them be 2X apart.
//      When exactly TWO exchanges are left, the price is their midpoint, so one bad exchange alone moves it by half their gap. Then
//      they must agree within twoExchangeBps instead (25 bps in the runner: one exchange moves the price at most about 12 bps,
//      where 75 bps would let it move about 37). Without twoExchangeBps the limit stays outlierBps.
//   5. The price is the median of the remaining exchanges' medians: one vote per exchange, however many trades it has, so a flood
//      of small trades on one thin exchange cannot move it.
// Refuse, never guess: any failed step gives ok: false and no price, so the round refunds. final is true when asking again
// cannot change the answer (every exchange answered, or did not list the pair); it is false when an exchange FAILED (an API
// error) and could still answer, so the runner may ask again until its own deadline.
// Comparisons are done by multiplying, not dividing ((a - b) * 10_000 <= b * bps), so "exactly outlierBps" is exact.
import { median } from './exchangePrices.mjs';

/** One exchange's part: { n, median, counts, why } (why: the reason it does not count, or null). Pure. */
export function exchangePart(result, fromSec, toSec, minPerExchange) {
  if (!result) return { n: 0, median: null, counts: false, why: 'not asked' };
  if (result.notListed) return { n: 0, median: null, counts: false, why: 'not listed', notListed: true };
  if (result.error) return { n: 0, median: null, counts: false, why: `failed: ${result.error}`, failed: true };
  const prices = (result.trades ?? []).filter((t) => t.ms >= fromSec * 1000 && t.ms < toSec * 1000).map((t) => t.price);
  const m = prices.length ? median(prices) : null;
  if (result.complete === false) return { n: prices.length, median: m, counts: false, why: 'answer capped (may not reach back to the window start)' };
  if (prices.length < minPerExchange) return { n: prices.length, median: m, counts: false, why: `only ${prices.length} trade${prices.length === 1 ? '' : 's'} (at least ${minPerExchange} needed)` };
  return { n: prices.length, median: m, counts: true, why: null };
}

/** |a - b| is within bps of base (a, b, base > 0): |a - b| * 10_000 <= base * bps. Pure. */
export const withinBps = (a, b, base, bps) => Math.abs(a - b) * 10_000 <= base * bps;

/** (high - low) / base in basis points, to 0.01. Pure. */
const spread = (values, base) => Math.round(((Math.max(...values) - Math.min(...values)) / base) * 1e6) / 100;

export function multiMedian(results, fromSec, toSec, rule) {
  const { minPerExchange, minExchanges, outlierBps } = rule;
  const twoExchangeBps = rule.twoExchangeBps ?? outlierBps;
  if (!(minPerExchange >= 1) || !(minExchanges >= 2) || !(outlierBps > 0)) throw new Error('multiMedian: the rule needs minPerExchange >= 1, minExchanges >= 2 and outlierBps > 0');
  if (!(twoExchangeBps > 0) || twoExchangeBps > outlierBps) throw new Error('multiMedian: twoExchangeBps must be above 0 and at most outlierBps');
  const parts = {};
  for (const [ex, r] of Object.entries(results)) parts[ex] = exchangePart(r, fromSec, toSec, minPerExchange);
  const failed = Object.keys(parts).filter((ex) => parts[ex].failed);
  const counting = Object.keys(parts).filter((ex) => parts[ex].counts);
  const base = { exchanges: parts, windowFrom: fromSec, windowTo: toSec, rule: { minPerExchange, minExchanges, outlierBps, twoExchangeBps } };
  // a refusal is final unless an exchange failed and could still answer if asked again
  const refuse = (reason, extra = {}) => ({ ok: false, final: failed.length === 0, reason, ...base, ...extra });

  if (counting.length < minExchanges) {
    return refuse(`only ${counting.length} exchange${counting.length === 1 ? '' : 's'} with at least ${minPerExchange} trades (at least ${minExchanges} needed)`);
  }
  const reference = median(counting.map((ex) => parts[ex].median));
  const dropped = counting.filter((ex) => !withinBps(parts[ex].median, reference, reference, outlierBps));
  const kept = counting.filter((ex) => !dropped.includes(ex));
  for (const ex of dropped) parts[ex] = { ...parts[ex], counts: false, why: `outlier: more than ${outlierBps} bps from the other exchanges` };
  if (kept.length < minExchanges) {
    return refuse(`the exchanges disagree: ${dropped.length} of ${counting.length} more than ${outlierBps} bps from the others`, { reference, dropped });
  }
  const medians = kept.map((ex) => parts[ex].median);
  const usd = median(medians);
  const limit = kept.length === 2 ? twoExchangeBps : outlierBps;
  if (!withinBps(Math.max(...medians), Math.min(...medians), usd, limit)) {
    return refuse(`the exchanges disagree: ${spread(medians, usd)} bps apart (at most ${limit}${kept.length === 2 && limit !== outlierBps ? ' with only 2 exchanges' : ''})`, { reference, dropped });
  }
  return {
    ok: true,
    usd,
    used: kept,
    dropped,
    reference,
    spreadBps: spread(medians, usd),
    trades: kept.reduce((s, ex) => s + parts[ex].n, 0),
    ...base,
  };
}
