// node --test runner/multiSource.test.mjs
// The multi-exchange rule wired into the runner (SOL vs HYPE plan, step 4): runner/exchangePrices.mjs RATIO_LEG_RULES and
// legWindow, and the planner's deadlines in runner/plan.mjs. Fake network only.
//
// Most tests below switch the rule on, inside the test only, for the SOL leg of SOL/BTC: a pair the runner knows that has no
// mainnet market. The rule itself is ON for SOL/HYPE only (step F); the tests marked "as before" prove ETH/BTC and the Up or
// Down markets are priced exactly as they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CFG } from './config.mjs';
import { createExchangePrices, RATIO_LEG_RULES, WINDOWS, WINDOW_SETTLE_SEC, legRule, legWindow } from './exchangePrices.mjs';
import { startReadyAfter, endWindowOpensAfter, startDeadline, priceDue } from './plan.mjs';
import { ratio18, toUsd8 } from './pairs.mjs';
import { makePriceLogEntry } from './priceLog.mjs';

const LOCK = 1_800_000_000;
const SOL_RULE = { seconds: 90, settleSec: 5, minPerExchange: 2, minExchanges: 2, outlierBps: 50, sources: ['bitfinex', 'coinbase', 'kraken', 'bitstamp'] };
const RULES = { 'SOL/BTC': { 'SOL/USD': SOL_RULE } };

/** A fake reader: per exchange, trade prices placed inside [from, to), or { error } / { notListed }. Records what was asked. */
function fakeReader(byExchange) {
  const asked = [];
  const read = async (exchange, pair, fromSec, toSec) => {
    asked.push({ exchange, pair, fromSec, toSec });
    const v = byExchange[exchange];
    if (!v) return { notListed: `${exchange}: not listed` };
    if (!Array.isArray(v)) return v;
    return { trades: v.map((price, i) => ({ ms: (fromSec + 1 + i) * 1000, price })), complete: true };
  };
  return { read, asked };
}

/** A fake Bitfinex for the BTC leg (the runner's own windowed rule): every window holds three trades at `btc`. */
function fakeBitfinex(btc, nowMs) {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    const start = Number(/start=(\d+)/.exec(url)?.[1] ?? nowMs() - 5000);
    const body = /limit=1&/.test(url) ? [[1, start + 1000, 1, btc]] : [[1, start + 1000, 1, btc], [2, start + 2000, 1, btc], [3, start + 3000, 1, btc]];
    return { ok: true, status: 200, json: async () => body, headers: new Headers({ date: new Date(nowMs()).toUTCString() }) };
  };
  return { fetchFn, urls };
}

test('switched on for SOL/HYPE only: every other leg keeps its coin\'s own rule, as before', async () => {
  const { PROPOSED_SOL_HYPE_LEG_RULES } = await import('./exchangePrices.mjs');
  assert.deepEqual(Object.keys(RATIO_LEG_RULES), ['SOL/HYPE']);
  assert.equal(RATIO_LEG_RULES['SOL/HYPE'], PROPOSED_SOL_HYPE_LEG_RULES);
  assert.equal(legRule('SOL/HYPE', 'SOL/USD'), PROPOSED_SOL_HYPE_LEG_RULES['SOL/USD']);
  assert.equal(legRule('SOL/HYPE', 'HYPE/USD'), PROPOSED_SOL_HYPE_LEG_RULES['HYPE/USD']);
  assert.deepEqual(legWindow('SOL/HYPE', 'HYPE/USD'), { seconds: 90, settleSec: 5 });
  assert.equal(legRule('ETH/BTC', 'ETH/USD'), null);
  assert.equal(legRule('ETH/BTC', 'BTC/USD'), null);
  assert.equal(legRule('SOL/USD', 'SOL/USD'), null);
  assert.deepEqual(legWindow('ETH/BTC', 'ETH/USD'), { seconds: WINDOWS['ETH/USD'].seconds, settleSec: WINDOW_SETTLE_SEC });
  assert.deepEqual(legWindow('BTC/USD', 'BTC/USD'), { seconds: 60, settleSec: 2 });
  assert.equal(legWindow('SOL/USD', 'SOL/USD'), null); // SOL/USD: today's single trade
  assert.equal(legWindow('SOL/BTC', 'SOL/USD'), null);
});

test("switched on: the planner's deadlines for ETH/BTC and the Up or Down markets are exactly as before", () => {
  const ethbtc = { name: 'ETH/BTC 1h', roundLength: 3600 };
  assert.equal(startReadyAfter(ethbtc, CFG), CFG.startAfter + 90 + 2); // ETH's 90 s window + 2 s
  assert.equal(endWindowOpensAfter(ethbtc, CFG), 3600 - CFG.endMargin - 90);
  const sol5 = { name: 'SOL/USD 5m', roundLength: 300 };
  assert.equal(startReadyAfter(sol5, CFG), CFG.startAfter); // a single trade: at once
  assert.equal(endWindowOpensAfter(sol5, CFG), 300 - CFG.endMargin);
  const btc5 = { name: 'BTC/USD 5m', roundLength: 300 };
  assert.equal(startReadyAfter(btc5, CFG), CFG.startAfter + 62);
});

test('planner with a multi-exchange leg: its window and settle time set the deadlines, and the end price still fits', () => {
  const cfg = { ...CFG, ratioLegRules: RULES };
  const m = { name: 'SOL/BTC 1h', roundLength: 3600 };
  assert.equal(startReadyAfter(m, cfg), CFG.startAfter + 90 + 5); // SOL: 90 s + 5 s settle (BTC: 60 + 2)
  assert.equal(endWindowOpensAfter(m, cfg), 3600 - CFG.endMargin - 90);
  assert.equal(startDeadline(m, cfg), Math.min(Math.max(3600 * CFG.startGiveUp, CFG.startAfter + 95 + CFG.startMargin), 3600 - CFG.endMargin - 90));
  // the end window closes endMargin before the end and can be read settleSec later: still before the end cutoff
  assert.ok(CFG.endMargin - SOL_RULE.settleSec > CFG.endCutoff, 'the end price is readable before the end cutoff');
  // a long window (10 minutes) on a 1-hour round still leaves the start deadline before the end window
  const long = { ...cfg, ratioLegRules: { 'SOL/BTC': { 'SOL/USD': { ...SOL_RULE, seconds: 600 } } } };
  assert.equal(startReadyAfter(m, long), CFG.startAfter + 605);
  assert.equal(endWindowOpensAfter(m, long), 3600 - CFG.endMargin - 600);
  assert.ok(startDeadline(m, long) > startReadyAfter(m, long) && startDeadline(m, long) <= endWindowOpensAfter(m, long));
  // and the SOL/USD market itself is not touched by the pair's rule
  assert.equal(startReadyAfter({ name: 'SOL/USD 1h', roundLength: 3600 }, cfg), CFG.startAfter);
});

test('planner: a start price is due from the lock until the start deadline, with a multi-exchange leg', () => {
  const cfg = { ...CFG, ratioLegRules: RULES, matchedOnly: false };
  const m = { id: 13, name: 'SOL/BTC 1h', roundLength: 3600, startOffset: 150, nextRound: 2, feed: { updates: [] }, rounds: {} };
  const lock = 150 + 3600; // round 1
  assert.equal(priceDue(m, lock + CFG.startAfter, cfg), 'start');
  assert.equal(priceDue(m, lock + startDeadline(m, cfg) - 1, cfg), 'start');
  assert.equal(priceDue(m, lock + startDeadline(m, cfg), cfg), null);
});

test('start price: the SOL leg from four exchanges, the BTC leg from Bitfinex as today; the ratio is the RatioGuard maths', async () => {
  let now = (LOCK + CFG.startAfter + 90 + 5) * 1000;
  const reader = fakeReader({ bitfinex: [80, 80.02], coinbase: [80.01, 80.01, 80.03], kraken: { error: 'timeout' }, bitstamp: [79.99, 80.01] });
  const bfx = fakeBitfinex(100_000, () => now);
  const prices = createExchangePrices({ fetchFn: bfx.fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: reader.read });
  const q = await prices.quote('SOL/BTC 1h', { firstTradeAfter: LOCK + CFG.startAfter });
  const sol = q.legs.find((l) => l.pair === 'SOL/USD');
  const btc = q.legs.find((l) => l.pair === 'BTC/USD');
  assert.equal(sol.method, 'multi-median');
  assert.equal(sol.price, String(toUsd8(80.01))); // medians 80.01, 80.01, 80 -> 80.01, as the 8-decimal number sent on chain
  assert.deepEqual(sol.used, ['bitfinex', 'coinbase', 'bitstamp']);
  assert.match(sol.exchanges.kraken.why, /failed: timeout/);
  assert.equal(sol.windowFrom, LOCK + CFG.startAfter);
  assert.equal(sol.windowTo, LOCK + CFG.startAfter + 90);
  assert.equal(btc.method, 'median'); // BTC keeps the runner's own Bitfinex window
  assert.equal(q.price, ratio18(toUsd8(80.01), toUsd8(100_000)));
  assert.equal(reader.asked.length, 4);
  assert.ok(reader.asked.every((a) => a.pair === 'SOL/USD' && a.fromSec === LOCK + CFG.startAfter && a.toSec === LOCK + CFG.startAfter + 90));
  assert.match(q.source, /Bitfinex, Coinbase, Kraken, Bitstamp/);
  // the price log keeps each exchange's figures for the multi-exchange leg
  const e = makePriceLogEntry({ action: { marketName: 'SOL/BTC 1h', market: 13, round: 1, why: 'start price' }, quote: q, txHash: '0x1', blockNumber: 1n, blockTimestamp: 2n, feed: '0xf', explorer: 'https://x', chainId: 5042 });
  const logged = e.legs.find((l) => l.pair === 'SOL/USD');
  assert.equal(logged.method, 'multi-median');
  assert.deepEqual(logged.used, ['bitfinex', 'coinbase', 'bitstamp']);
  assert.equal(logged.exchanges.coinbase.n, 3);
  assert.equal(e.legs.find((l) => l.pair === 'BTC/USD').exchanges, undefined);
});

test('end price: the window closes endMargin before the round ends', async () => {
  const endsAt = LOCK + 3600;
  let now = (endsAt - CFG.endMargin + 5) * 1000;
  const reader = fakeReader({ bitfinex: [81, 81], bitstamp: [81.02, 81.02] });
  const prices = createExchangePrices({ fetchFn: fakeBitfinex(100_000, () => now).fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: reader.read });
  const q = await prices.quote('SOL/BTC 1h', { endsAt });
  const sol = q.legs.find((l) => l.pair === 'SOL/USD');
  assert.equal(sol.windowTo, endsAt - CFG.endMargin);
  assert.equal(sol.windowFrom, endsAt - CFG.endMargin - 90);
  assert.equal(sol.price, String(toUsd8(81.01)));
});

test('not over yet: before the window closed settleSec ago the runner is told to ask again (not final)', async () => {
  const now = (LOCK + CFG.startAfter + 90 + 4) * 1000; // one second too early
  const reader = fakeReader({ bitfinex: [80, 80], bitstamp: [80, 80] });
  const prices = createExchangePrices({ fetchFn: fakeBitfinex(100_000, () => now).fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: reader.read });
  await assert.rejects(prices.quote('SOL/BTC 1h', { firstTradeAfter: LOCK + CFG.startAfter }), (e) => /not over yet; will try again/.test(e.message) && !e.final);
  assert.equal(reader.asked.length, 0);
});

test('refuse, final: the exchanges disagree, so no price and the round refunds', async () => {
  const now = (LOCK + CFG.startAfter + 95) * 1000;
  const reader = fakeReader({ bitfinex: [80, 80], bitstamp: [81, 81] }); // 125 bps apart, no third exchange
  const prices = createExchangePrices({ fetchFn: fakeBitfinex(100_000, () => now).fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: reader.read });
  await assert.rejects(prices.quote('SOL/BTC 1h', { firstTradeAfter: LOCK + CFG.startAfter }), (e) => e.final === true && /disagree/.test(e.message) && /no price, so the round refunds/.test(e.message));
});

test('refuse, final: too few trades; not final while a failed exchange could still answer', async () => {
  const now = (LOCK + CFG.startAfter + 95) * 1000;
  const few = createExchangePrices({ fetchFn: fakeBitfinex(100_000, () => now).fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: fakeReader({ bitfinex: [80, 80], bitstamp: [80] }).read });
  await assert.rejects(few.quote('SOL/BTC 1h', { firstTradeAfter: LOCK + CFG.startAfter }), (e) => e.final === true && /only 1 exchange/.test(e.message));
  const failing = createExchangePrices({ fetchFn: fakeBitfinex(100_000, () => now).fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: fakeReader({ bitfinex: [80, 80], coinbase: { error: 'fetch failed' } }).read });
  await assert.rejects(failing.quote('SOL/BTC 1h', { firstTradeAfter: LOCK + CFG.startAfter }), (e) => e.final === false && /will try again/.test(e.message));
});

test('the SOL/USD market keeps its single trade from Bitfinex, even with the pair\'s rule switched on', async () => {
  const now = (LOCK + 10) * 1000;
  const reader = fakeReader({ bitfinex: [1, 1], bitstamp: [1, 1] });
  const bfx = fakeBitfinex(80.5, () => now);
  const prices = createExchangePrices({ fetchFn: bfx.fetchFn, nowMs: () => now, ratioLegRules: RULES, readTrades: reader.read });
  const q = await prices.quote('SOL/USD 5m', { firstTradeAfter: LOCK + CFG.startAfter });
  assert.equal(q.usd, 80.5);
  assert.equal(q.method, undefined); // a single trade, as today
  assert.equal(reader.asked.length, 0); // the other exchanges are never asked
  assert.match(bfx.urls[0], /tSOLUSD\/hist\?limit=1&sort=1&start=/);
});

test('as before, with the runner\'s own rules (SOL/HYPE switched on): ETH/BTC and the Up or Down markets never ask the other exchanges', async () => {
  const now = (LOCK + CFG.startAfter + 95) * 1000;
  const five = [1, 1, 1, 1, 1];
  const reader = fakeReader({ bitfinex: five, coinbase: five, kraken: five, bitstamp: five });
  const bfx = fakeBitfinex(2_000, () => now);
  const prices = createExchangePrices({ fetchFn: bfx.fetchFn, nowMs: () => now, minGapMs: 0, readTrades: reader.read }); // no ratioLegRules: the default
  const eb = await prices.quote('ETH/BTC 1h', { firstTradeAfter: LOCK + CFG.startAfter });
  assert.deepEqual(eb.legs.map((l) => [l.pair, l.method]), [['ETH/USD', 'median'], ['BTC/USD', 'median']]); // Bitfinex windows
  assert.equal(eb.price, 10n ** 18n);
  const btc = await prices.quote('BTC/USD 5m', { firstTradeAfter: LOCK + CFG.startAfter });
  assert.equal(btc.method, 'median');
  const sol = await prices.quote('SOL/USD 5m', { firstTradeAfter: LOCK + CFG.startAfter });
  assert.equal(sol.method, undefined); // a single trade
  assert.equal(reader.asked.length, 0);
  assert.ok(bfx.urls.every((u) => u.includes('api-pub.bitfinex.com')), bfx.urls.join(' '));
  // and SOL/HYPE itself now uses the several exchanges by default. The four Bitfinex requests above fill the room the Bitfinex budget
  // leaves SOL/HYPE (runner/bitfinexBudget.mjs), so this time SOL/HYPE leaves Bitfinex out and is priced from the other three.
  assert.equal(bfx.urls.length, 4);
  const sh = await prices.quote('SOL/HYPE 1h', { firstTradeAfter: LOCK + CFG.startAfter });
  assert.deepEqual(sh.legs.map((l) => l.method), ['multi-median', 'multi-median']);
  assert.equal(reader.asked.length, 6);
  assert.ok(reader.asked.every((a) => a.exchange !== 'bitfinex'));
  assert.ok(sh.legs.every((l) => /keep Bitfinex free for the other markets/.test(l.exchanges.bitfinex.why)));
});

test('a multi-exchange leg has no "latest" price, only start and end prices', async () => {
  const prices = createExchangePrices({ fetchFn: fakeBitfinex(100_000, () => LOCK * 1000).fetchFn, nowMs: () => LOCK * 1000, ratioLegRules: RULES, readTrades: fakeReader({}).read });
  await assert.rejects(prices.quote('SOL/BTC 1h'), /for a start or an end price only/);
});

// ---- step 6: SOL vs HYPE config (switched off) ----

test('SOL/HYPE with the rule switched off (rules {}): a SOL/HYPE quote is refused, never priced from Bitfinex alone', async () => {
  const { legsOf, decimalsOf } = await import('./pairs.mjs');
  const { SYMBOLS, PROPOSED_SOL_HYPE_LEG_RULES } = await import('./exchangePrices.mjs');
  assert.deepEqual(legsOf('SOL/HYPE'), ['SOL/USD', 'HYPE/USD']);
  assert.equal(decimalsOf('SOL/HYPE'), 18);
  assert.equal(SYMBOLS['HYPE/USD'], undefined); // no single-exchange source on purpose
  assert.ok(PROPOSED_SOL_HYPE_LEG_RULES['SOL/USD'] && PROPOSED_SOL_HYPE_LEG_RULES['HYPE/USD']);
  const now = (LOCK + 10) * 1000;
  const reader = fakeReader({ bitfinex: [1, 1], bitstamp: [1, 1] });
  const prices = createExchangePrices({ fetchFn: fakeBitfinex(80, () => now).fetchFn, nowMs: () => now, ratioLegRules: {}, readTrades: reader.read });
  await assert.rejects(prices.quote('SOL/HYPE 1h', { firstTradeAfter: LOCK + CFG.startAfter }), /no real price source for market HYPE\/USD/);
  assert.equal(reader.asked.length, 0);
});

test('the proposed SOL/HYPE values, switched on inside this test: both legs from several exchanges, deadlines fit', async () => {
  const { PROPOSED_SOL_HYPE_LEG_RULES } = await import('./exchangePrices.mjs');
  const rules = { 'SOL/HYPE': PROPOSED_SOL_HYPE_LEG_RULES };
  const m = { name: 'SOL/HYPE 1h', roundLength: 3600 };
  const cfg = { ...CFG, ratioLegRules: rules };
  assert.equal(startReadyAfter(m, cfg), CFG.startAfter + 90 + 5);
  assert.equal(endWindowOpensAfter(m, cfg), 3600 - CFG.endMargin - 90);
  assert.ok(CFG.endMargin - PROPOSED_SOL_HYPE_LEG_RULES['HYPE/USD'].settleSec > CFG.endCutoff);
  const now = (LOCK + CFG.startAfter + 95) * 1000;
  const reader = fakeReader({ bitfinex: [72, 72, 72.02, 72.02, 72.02], coinbase: [72.01, 72.01, 72.01, 72.01, 72.01], kraken: [72, 72, 72, 72.01, 72.01], bitstamp: [72.02, 72.02, 72.02, 72.02, 72.02] });
  // the reader is per leg in real life; here the same fake prices serve both legs, so the ratio is about 1
  const prices = createExchangePrices({ fetchFn: async () => { throw new Error('Bitfinex single-exchange path must not be used'); }, nowMs: () => now, ratioLegRules: rules, readTrades: reader.read });
  const q = await prices.quote('SOL/HYPE 1h', { firstTradeAfter: LOCK + CFG.startAfter });
  assert.deepEqual(q.legs.map((l) => [l.pair, l.method]), [['SOL/USD', 'multi-median'], ['HYPE/USD', 'multi-median']]);
  assert.equal(reader.asked.length, 8); // four exchanges per leg
  assert.equal(q.price, 10n ** 18n);
});
