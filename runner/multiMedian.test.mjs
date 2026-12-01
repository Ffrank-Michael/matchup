// node --test runner/multiMedian.test.mjs
// The multi-exchange price rule (runner/multiMedian.mjs): the normal case, the outlier rule at its exact limit, and every
// refuse-to-guess case. Pure: no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { multiMedian, exchangePart, withinBps } from './multiMedian.mjs';

const FROM = 1_800_000_000;
const TO = FROM + 90;
const RULE = { minPerExchange: 2, minExchanges: 2, outlierBps: 50 };
/** An exchange that answered in full with these trade prices, all inside the window. */
const ok = (...prices) => ({ trades: prices.map((price, i) => ({ ms: (FROM + 10 + i) * 1000, price })), complete: true });

test('normal case: three exchanges agree; the price is the median of their medians', () => {
  const r = multiMedian({ bitfinex: ok(100, 100.2), coinbase: ok(100.1, 100.1, 100.3), kraken: ok(99.9, 100.1) }, FROM, TO, RULE);
  assert.equal(r.ok, true);
  assert.deepEqual(r.used, ['bitfinex', 'coinbase', 'kraken']);
  assert.equal(r.usd, 100.1); // medians 100.1, 100.1, 100
  assert.equal(r.trades, 7);
  assert.deepEqual(r.dropped, []);
});

test('one vote per exchange: many trades on one exchange do not outweigh the others', () => {
  const r = multiMedian({ bitfinex: ok(100, 100), bitstamp: ok(100.2, 100.2), kraken: ok(...Array(50).fill(100.4)) }, FROM, TO, RULE);
  assert.equal(r.ok, true);
  assert.equal(r.usd, 100.2); // medians 100, 100.2, 100.4: the median is 100.2, not 100.4
});

test('median of medians with an even count: the mean of the middle two', () => {
  const r = multiMedian({ bitfinex: ok(100, 100), coinbase: ok(100.2, 100.2), kraken: ok(100.1, 100.1), bitstamp: ok(100.3, 100.3) }, FROM, TO, RULE);
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.usd - 100.15) < 1e-9);
});

test('outlier rule: exactly the limit is kept, one bps more is dropped', () => {
  const kept = multiMedian({ bitfinex: ok(100, 100), coinbase: ok(100, 100), kraken: ok(100.5, 100.5) }, FROM, TO, RULE); // 50 bps
  assert.equal(kept.ok, true);
  assert.deepEqual(kept.dropped, []);
  assert.deepEqual(kept.used, ['bitfinex', 'coinbase', 'kraken']);
  const dropped = multiMedian({ bitfinex: ok(100, 100), coinbase: ok(100, 100), kraken: ok(100.51, 100.51) }, FROM, TO, RULE); // 51 bps
  assert.equal(dropped.ok, true);
  assert.deepEqual(dropped.dropped, ['kraken']);
  assert.deepEqual(dropped.used, ['bitfinex', 'coinbase']);
  assert.equal(dropped.usd, 100);
  assert.match(dropped.exchanges.kraken.why, /outlier/);
  assert.equal(withinBps(100.5, 100, 100, 50), true);
  assert.equal(withinBps(100.51, 100, 100, 50), false);
});

test('refuse: two exchanges that disagree (no third to settle it) give no price, final', () => {
  const r = multiMedian({ bitfinex: ok(100, 100), bitstamp: ok(101, 101) }, FROM, TO, RULE); // 100 bps apart
  assert.equal(r.ok, false);
  assert.equal(r.final, true);
  assert.match(r.reason, /disagree/);
  assert.equal(r.usd, undefined);
});

test('refuse: two exchanges each within the limit of their middle but further apart than it from each other', () => {
  const r = multiMedian({ bitfinex: ok(100, 100), bitstamp: ok(100.8, 100.8) }, FROM, TO, RULE); // 40 bps from the middle, 80 apart
  assert.equal(r.ok, false);
  assert.match(r.reason, /79\.68 bps apart \(at most 50\)/); // 0.8 over the price 100.4
  assert.equal(r.final, true);
});

test('refuse: one exchange only, however many trades it has', () => {
  const r = multiMedian({ bitfinex: ok(...Array(30).fill(100)), coinbase: { notListed: 'Coinbase: NotFound' }, kraken: ok(100), bitstamp: ok() }, FROM, TO, RULE);
  assert.equal(r.ok, false);
  assert.equal(r.final, true);
  assert.match(r.reason, /only 1 exchange with at least 2 trades/);
});

test('an exchange with 1 trade does not count (minPerExchange 2)', () => {
  const part = exchangePart(ok(100), FROM, TO, 2);
  assert.equal(part.counts, false);
  assert.match(part.why, /only 1 trade/);
  const r = multiMedian({ bitfinex: ok(100, 100), coinbase: ok(100.1, 100.1), kraken: ok(150) }, FROM, TO, RULE);
  assert.equal(r.ok, true);
  assert.deepEqual(r.used, ['bitfinex', 'coinbase']); // the 1-trade kraken is not even an outlier candidate
});

test('a capped answer does not count', () => {
  const capped = { ...ok(100, 100, 100), complete: false };
  assert.match(exchangePart(capped, FROM, TO, 2).why, /capped/);
  const r = multiMedian({ bitfinex: capped, coinbase: ok(100, 100) }, FROM, TO, RULE);
  assert.equal(r.ok, false);
  assert.equal(r.final, true);
});

test('a failed exchange is left out; the refusal is not final while it could still answer', () => {
  const fine = multiMedian({ bitfinex: ok(100, 100), coinbase: { error: 'fetch failed' }, bitstamp: ok(100.1, 100.1) }, FROM, TO, RULE);
  assert.equal(fine.ok, true);
  assert.deepEqual(fine.used, ['bitfinex', 'bitstamp']);
  assert.match(fine.exchanges.coinbase.why, /failed: fetch failed/);
  const short = multiMedian({ bitfinex: ok(100, 100), coinbase: { error: 'timeout' }, kraken: { notListed: 'Kraken: Unknown asset pair' } }, FROM, TO, RULE);
  assert.equal(short.ok, false);
  assert.equal(short.final, false); // ask again: coinbase may answer
  const noFailure = multiMedian({ bitfinex: ok(100, 100), kraken: { notListed: 'Kraken: Unknown asset pair' } }, FROM, TO, RULE);
  assert.equal(noFailure.final, true); // nothing failed: asking again gives the same answer
});

test('window boundaries: a trade at the start counts, a trade at the end does not', () => {
  const edge = { trades: [{ ms: FROM * 1000, price: 100 }, { ms: TO * 1000 - 1, price: 100 }, { ms: TO * 1000, price: 999 }, { ms: FROM * 1000 - 1, price: 999 }], complete: true };
  const part = exchangePart(edge, FROM, TO, 2);
  assert.deepEqual([part.n, part.median, part.counts], [2, 100, true]);
});

test('refuse: no exchange has any data', () => {
  const r = multiMedian({ bitfinex: ok(), coinbase: { notListed: 'x' }, kraken: ok(), bitstamp: ok() }, FROM, TO, RULE);
  assert.equal(r.ok, false);
  assert.equal(r.final, true);
  assert.match(r.reason, /only 0 exchanges/);
});

test('a rule that could let one exchange decide is refused', () => {
  assert.throws(() => multiMedian({}, FROM, TO, { minPerExchange: 2, minExchanges: 1, outlierBps: 50 }), /minExchanges >= 2/);
  assert.throws(() => multiMedian({}, FROM, TO, { minPerExchange: 0, minExchanges: 2, outlierBps: 50 }), /minPerExchange >= 1/);
  assert.throws(() => multiMedian({}, FROM, TO, { minPerExchange: 2, minExchanges: 2, outlierBps: 0 }), /outlierBps > 0/);
});
