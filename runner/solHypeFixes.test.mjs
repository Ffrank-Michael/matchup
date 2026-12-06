// node --test runner/solHypeFixes.test.mjs
// The fixes from the review of the SOL/HYPE price rule (6 Dec 2026, docs/HANDOFF.md "Open risks"):
//   finding 1  two exchanges left must agree within 25 bps; at least 5 trades per exchange
//   finding 3  no 20% jump check on the multi-exchange legs nor on the SOL/HYPE ratio
//   finding 4  answers remembered per window, one try every 30 s, Bitfinex only within the room the other markets leave
//   finding 5  both SOL/HYPE coins read at once
// and ETH/BTC and the Up or Down markets priced exactly as before (runner/asBefore.fixture.json was made by the code before the fixes).
// Fake network only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { multiMedian } from './multiMedian.mjs';
import { createExchangePrices, PROPOSED_SOL_HYPE_LEG_RULES, RATIO_LEG_RULES } from './exchangePrices.mjs';
import { createBitfinexBudget, ROOM, MULTI_PER_MIN, COOLDOWN_MS } from './bitfinexBudget.mjs';
import { createStartClock } from './mainnet.mjs';
import { CFG } from './config.mjs';

const LOCK = 1_800_000_000;
const FROM = LOCK + CFG.startAfter;
const TO = FROM + 90;
const RULE = PROPOSED_SOL_HYPE_LEG_RULES['SOL/USD'];
/** An exchange that answered in full: n trades at one price, inside the window. */
const ok = (price, n = 5) => ({ trades: Array.from({ length: n }, (_, i) => ({ ms: (FROM + 1 + i) * 1000, price })), complete: true });
const bps = (a, b) => ((a - b) / b) * 10_000;

/**
 * A fake reader of the four exchanges: answer(exchange, pair, call) -> trade prices (5 trades at one price when a number), an
 * { error } / { notListed } answer, or null (not listed). `call` counts that exchange's reads for that pair (0 first).
 */
function fakeReader(answer) {
  const asked = [];
  const read = async (exchange, pair, fromSec, toSec) => {
    const call = asked.filter((a) => a.exchange === exchange && a.pair === pair).length;
    asked.push({ exchange, pair, fromSec, toSec });
    const v = answer(exchange, pair, call);
    if (v === null || v === undefined) return { notListed: `${exchange}: not listed` };
    if (typeof v === 'number') return { trades: Array.from({ length: 5 }, (_, i) => ({ ms: (fromSec + 1 + i) * 1000, price: v })), complete: true };
    return v;
  };
  return { read, asked };
}
const noBitfinexSingle = async () => { throw new Error('the single-exchange Bitfinex path must not be used here'); };

// ------------------------------------------------------------------------------------------------ finding 1: two exchanges

test('finding 1: the runner values: at least 5 trades, at least 2 exchanges, 75 bps outlier limit, 25 bps with only 2 exchanges', () => {
  for (const leg of ['SOL/USD', 'HYPE/USD']) {
    const r = RATIO_LEG_RULES['SOL/HYPE'][leg];
    assert.deepEqual([r.minPerExchange, r.minExchanges, r.outlierBps, r.twoExchangeBps], [5, 2, 75, 25]);
  }
  // 4 trades are not enough
  const r = multiMedian({ bitfinex: ok(100, 4), coinbase: ok(100), kraken: ok(100) }, FROM, TO, RULE);
  assert.deepEqual(r.used, ['coinbase', 'kraken']);
  assert.match(r.exchanges.bitfinex.why, /only 4 trades \(at least 5 needed\)/);
});

test('finding 1: with 2 exchanges left, one bad exchange moves the price at most about 12 bps (it was about 37)', () => {
  const honest = 100;
  let worst = 0, accepted = 0;
  for (let bad = 99; bad <= 101; bad = Math.round((bad + 0.001) * 1000) / 1000) {
    const r = multiMedian({ coinbase: ok(honest, 900), bitstamp: ok(bad) }, FROM, TO, RULE);
    if (!r.ok) continue;
    accepted++;
    worst = Math.max(worst, Math.abs(bps(r.usd, honest)));
  }
  assert.ok(accepted > 0);
  assert.ok(worst <= 12.5, `worst move ${worst} bps`);
  assert.ok(worst > 12, `the limit is reached: ${worst} bps`);
  // the edge: 25 bps apart is accepted, a bit more is refused
  assert.equal(multiMedian({ coinbase: ok(100), bitstamp: ok(100.25) }, FROM, TO, RULE).ok, true);
  const refused = multiMedian({ coinbase: ok(100), bitstamp: ok(100.26) }, FROM, TO, RULE);
  assert.equal(refused.ok, false);
  assert.equal(refused.final, true);
  assert.match(refused.reason, /the exchanges disagree: 25\.97 bps apart \(at most 25 with only 2 exchanges\)/);
  // before the fix (no twoExchangeBps: the 75 bps limit for 2 exchanges too) the same bad exchange could move it about 37 bps
  const before = multiMedian({ coinbase: ok(100), bitstamp: ok(100.74) }, FROM, TO, { ...RULE, twoExchangeBps: undefined });
  assert.equal(before.ok, true);
  assert.ok(bps(before.usd, 100) > 36);
});

test('finding 1: with 3 or 4 exchanges the 75 bps outlier limit is kept', () => {
  // 70 bps apart, 3 exchanges: kept, and the median is an honest exchange
  const three = multiMedian({ coinbase: ok(100), kraken: ok(100), bitstamp: ok(100.7) }, FROM, TO, RULE);
  assert.equal(three.ok, true);
  assert.deepEqual(three.used, ['coinbase', 'kraken', 'bitstamp']);
  assert.equal(three.usd, 100);
  // 4 exchanges, 74 bps spread: kept
  const four = multiMedian({ bitfinex: ok(100), coinbase: ok(100.2), kraken: ok(100.3), bitstamp: ok(100.74) }, FROM, TO, RULE);
  assert.equal(four.ok, true);
  assert.equal(four.used.length, 4);
  // 3 exchanges, one more than 75 bps out: dropped, and the 2 left are held to 25 bps
  const dropped = multiMedian({ coinbase: ok(100), kraken: ok(100.2), bitstamp: ok(101.5) }, FROM, TO, RULE);
  assert.equal(dropped.ok, true);
  assert.deepEqual(dropped.dropped, ['bitstamp']);
  const droppedTooFar = multiMedian({ coinbase: ok(100), kraken: ok(100.3), bitstamp: ok(101.5) }, FROM, TO, RULE);
  assert.equal(droppedTooFar.ok, false);
  assert.match(droppedTooFar.reason, /with only 2 exchanges/);
});

test('finding 1: twoExchangeBps must be above 0 and at most outlierBps; without it the old rule applies', () => {
  const base = { minPerExchange: 2, minExchanges: 2, outlierBps: 75 };
  assert.throws(() => multiMedian({}, FROM, TO, { ...base, twoExchangeBps: 0 }), /twoExchangeBps/);
  assert.throws(() => multiMedian({}, FROM, TO, { ...base, twoExchangeBps: 80 }), /twoExchangeBps/);
  const r = multiMedian({ coinbase: ok(100), bitstamp: ok(100.7) }, FROM, TO, base);
  assert.equal(r.ok, true);
  assert.equal(r.rule.twoExchangeBps, 75);
});

// ------------------------------------------------------------------------------------------------ finding 3: no jump check

test('finding 3: SOL/HYPE has no 20% jump check: a 30% move after the last price is still priced (the Chainlink band covers it)', async () => {
  let now = (TO + 5) * 1000;
  let sol = 100;
  const reader = fakeReader((ex, pair) => (pair === 'SOL/USD' ? sol : 30));
  const prices = createExchangePrices({ fetchFn: noBitfinexSingle, nowMs: () => now, readTrades: reader.read });
  const start = await prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM });
  assert.equal(start.legs[0].usd, 100);
  sol = 130; // SOL +30%: the ratio moves 30% too
  now = (LOCK + 3600 - CFG.endMargin + 5) * 1000;
  const end = await prices.quote('SOL/HYPE 1h', { endsAt: LOCK + 3600 });
  assert.equal(end.legs[0].usd, 130);
  assert.ok(Math.abs(end.usd / start.usd - 1.3) < 1e-9);
});

test('finding 3: ETH/BTC and the Up or Down markets keep their 20% jump check', async () => {
  let now = (LOCK + 97) * 1000;
  let btc = 100_000;
  const fetchFn = async (url) => {
    const start = Number(/start=(\d+)/.exec(url)?.[1]);
    const p = url.includes('tBTCUSD') ? btc : 3_000;
    return { ok: true, status: 200, headers: new Headers({ date: new Date(now).toUTCString() }), json: async () => [1, 2, 3].map((i) => [i, start + i * 1000, 1, p]) };
  };
  const prices = createExchangePrices({ fetchFn, nowMs: () => now, minGapMs: 0 });
  await prices.quote('BTC/USD 5m', { firstTradeAfter: FROM });
  await prices.quote('ETH/BTC 1h', { firstTradeAfter: FROM });
  btc = 130_000;
  now = (LOCK + 3600 - CFG.endMargin + 3) * 1000;
  await assert.rejects(prices.quote('BTC/USD 1h', { endsAt: LOCK + 3600 }), /BTC\/USD moved from 100000 to 130000 \(over 20%\)/);
  await assert.rejects(prices.quote('ETH/BTC 1h', { endsAt: LOCK + 3600 }), /over 20%/);
});

// ------------------------------------------------------------------------------------------------ finding 4: retries

test('finding 4: a retry asks only the exchange that failed; the others are remembered for that window', async () => {
  let now = (TO + 5) * 1000;
  // first try: Coinbase fails, Kraken has too few trades, Bitstamp not listed -> only Bitfinex counts: not final
  const reader = fakeReader((ex, pair, call) => (ex === 'bitfinex' ? 100 : ex === 'coinbase' ? (call === 0 ? { error: 'fetch failed' } : 100.1) : ex === 'kraken' ? ok(100, 2) : null));
  const prices = createExchangePrices({ fetchFn: noBitfinexSingle, nowMs: () => now, readTrades: reader.read });
  await assert.rejects(prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM }), (e) => e.final === false && /will try again/.test(e.message));
  assert.equal(reader.asked.length, 8); // four exchanges, two coins
  now += 30_000;
  const q = await prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM });
  assert.deepEqual(reader.asked.slice(8).map((a) => [a.exchange, a.pair]), [['coinbase', 'SOL/USD'], ['coinbase', 'HYPE/USD']]);
  assert.deepEqual(q.legs[0].used, ['bitfinex', 'coinbase']);
  assert.ok(Math.abs(q.legs[0].usd - 100.05) < 1e-9);
});

test('finding 4: SOL/HYPE is tried at most once every 30 s; an early retry asks nobody and is not final', async () => {
  let now = (TO + 5) * 1000;
  const reader = fakeReader((ex) => (ex === 'coinbase' ? { error: 'timeout' } : null));
  const prices = createExchangePrices({ fetchFn: noBitfinexSingle, nowMs: () => now, readTrades: reader.read });
  await assert.rejects(prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM }), (e) => e.final === false);
  const asked = reader.asked.length;
  now += 29_000;
  await assert.rejects(prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM }), (e) => e.final !== true && /asked less than 30 s ago; will try again/.test(e.message));
  assert.equal(reader.asked.length, asked);
  now += 1_000;
  await assert.rejects(prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM }), (e) => e.final === false && /Coinbase failed: timeout/.test(e.message));
  assert.ok(reader.asked.length > asked);
});

test('finding 4: the Bitfinex budget: room for SOL/HYPE only while the runner is quiet, at most 2 a minute, none after a rate limit', () => {
  let now = 0;
  const b = createBitfinexBudget({ nowMs: () => now });
  assert.deepEqual([ROOM, MULTI_PER_MIN, COOLDOWN_MS], [4, 2, 120_000]);
  assert.equal(b.multiRefusal(), null);
  b.sent(true); b.sent(true);
  assert.match(b.multiRefusal(), /SOL\/HYPE already sent 2 Bitfinex requests/);
  now = 60_000; // a minute later they no longer count
  assert.equal(b.multiRefusal(), null);
  for (let i = 0; i < 4; i++) b.sent(false); // the BTC, ETH and SOL markets: counted, never refused
  assert.match(b.multiRefusal(), /the runner sent 4 Bitfinex requests in the last minute/);
  now = 120_000;
  assert.equal(b.multiRefusal(), null);
  b.answer('Bitfinex answered HTTP 429 (too many requests: rate limited)');
  assert.match(b.multiRefusal(), /rate limited/);
  now = 120_000 + COOLDOWN_MS - 1;
  assert.match(b.multiRefusal(), /rate limited/);
  now = 120_000 + COOLDOWN_MS;
  assert.equal(b.multiRefusal(), null);
  b.answer('Bitfinex error 11010: ratelimit: error');
  assert.match(b.multiRefusal(), /rate limited/);
  b.answer('fetch failed'); // any other failure starts no cooldown
  assert.deepEqual(b.count(), { all: 0, multi: 0 });
});

test('finding 4: while Bitfinex keeps failing for SOL/HYPE, it is asked at most 2 times in any minute', async () => {
  let now = (TO + 5) * 1000;
  const reader = fakeReader((ex) => (ex === 'bitfinex' ? { error: 'Bitfinex HTTP 500' } : ex === 'coinbase' ? 100 : null)); // never enough: always tried again
  const prices = createExchangePrices({ fetchFn: noBitfinexSingle, nowMs: () => now, readTrades: reader.read });
  const bitfinexAt = [];
  for (let t = 0; t < 15 * 60; t += 3) { // 15 minutes, a try every 3 s as the runner's fast tick
    const before = reader.asked.filter((a) => a.exchange === 'bitfinex').length;
    await prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM }).catch(() => {});
    const after = reader.asked.filter((a) => a.exchange === 'bitfinex').length;
    for (let i = before; i < after; i++) bitfinexAt.push(now);
    now += 3_000;
  }
  assert.ok(bitfinexAt.length > 0);
  for (const t of bitfinexAt) assert.ok(bitfinexAt.filter((x) => x > t - 60_000 && x <= t).length <= MULTI_PER_MIN, 'at most 2 in any minute');
  const coinbaseAsks = reader.asked.filter((a) => a.exchange === 'coinbase').length;
  assert.equal(coinbaseAsks, 2); // remembered after the first try: one per coin
});

test('finding 4: after a rate limit on a BTC market, SOL/HYPE stays off Bitfinex for 2 minutes; BTC itself is not held back', async () => {
  let now = (TO + 5) * 1000;
  let limited = true;
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    if (limited) return { ok: false, status: 429, json: async () => ['error', 11010, 'ratelimit: error'], headers: new Headers() };
    const start = Number(/start=(\d+)/.exec(url)?.[1]);
    return { ok: true, status: 200, headers: new Headers({ date: new Date(now).toUTCString() }), json: async () => [1, 2, 3].map((i) => [i, start + i * 1000, 1, 100_000]) };
  };
  const reader = fakeReader(() => 100);
  const prices = createExchangePrices({ fetchFn, nowMs: () => now, readTrades: reader.read });
  await assert.rejects(prices.quote('BTC/USD 5m', { firstTradeAfter: FROM }), /429/);
  const q = await prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM }); // priced from the other three
  assert.ok(q.legs.every((l) => /rate limited/.test(l.exchanges.bitfinex.why)));
  assert.equal(reader.asked.filter((a) => a.exchange === 'bitfinex').length, 0);
  now += 6_000; limited = false;
  const btc = await prices.quote('BTC/USD 5m', { firstTradeAfter: FROM }); // BTC asks Bitfinex again at once, as before
  assert.equal(btc.method, 'median');
  assert.equal(urls.length, 2);
  now += COOLDOWN_MS; // after the cooldown SOL/HYPE may ask Bitfinex again (a new window: nothing remembered)
  await prices.quote('SOL/HYPE 1h', { endsAt: Math.floor(now / 1000) + CFG.endMargin - 5 });
  assert.equal(reader.asked.filter((a) => a.exchange === 'bitfinex').length, 2);
});

test('finding 4: the runner shares ONE budget between the price module and the guide', () => {
  const src = fs.readFileSync(new URL('./run-mainnet.mjs', import.meta.url), 'utf8');
  assert.match(src, /const bitfinexBudget = createBitfinexBudget\(\);/);
  assert.match(src, /createGuide\(\{[^\n]*bitfinexBudget \}\)/);
  assert.match(src, /createExchangePrices\(\{ onExchangeResult: exchangeHealth\.record, bitfinexBudget \}\)/);
});

// ------------------------------------------------------------------------------------------------ finding 5: both coins at once

test('finding 5: both SOL/HYPE coins are read at once: every read starts before any answer comes back', async () => {
  const now = (TO + 5) * 1000;
  const events = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const read = async (exchange, pair, fromSec) => {
    events.push(`ask ${pair} ${exchange}`);
    await gate;
    return { trades: Array.from({ length: 5 }, (_, i) => ({ ms: (fromSec + 1 + i) * 1000, price: pair === 'SOL/USD' ? 150 : 30 })), complete: true };
  };
  const prices = createExchangePrices({ fetchFn: noBitfinexSingle, nowMs: () => now, readTrades: read });
  const p = prices.quote('SOL/HYPE 1h', { firstTradeAfter: FROM });
  await new Promise((r) => setImmediate(r));
  assert.equal(events.length, 8, 'all eight reads (four exchanges, two coins) are out before any answer');
  release();
  const q = await p;
  assert.equal(q.legs[0].quotedAt, q.legs[1].quotedAt); // the same clock time for both coins
  assert.equal(q.usd, 5);
});

test('finding 5: a slow lookup no longer fails the first start-clock check (it did: the first coin\'s time counted as chain lag)', async () => {
  let now = (LOCK + 200) * 1000;
  const read = async (exchange, pair, fromSec) => {
    if (exchange === 'bitstamp') { await new Promise((r) => setImmediate(r)); now += 4_000; } // each coin's lookup takes 4 s
    return { trades: Array.from({ length: 5 }, (_, i) => ({ ms: (fromSec + 1 + i) * 1000, price: pair === 'SOL/USD' ? 140 : 30 })), complete: true };
  };
  const prices = createExchangePrices({ fetchFn: noBitfinexSingle, nowMs: () => now, readTrades: read });
  const clock = createStartClock();
  const planned = FROM;
  const chainNow = Math.floor(now / 1000);
  const q = await prices.quote('SOL/HYPE 1h', { firstTradeAfter: clock.startAfter(planned) });
  assert.doesNotThrow(() => clock.check(planned, q, chainNow));
});

// ------------------------------------------------------------------------------------------------ as before

/** ETH/BTC and the Up or Down markets through the price module with a fake Bitfinex: every answer, error and request. */
async function asBeforeScenario() {
  let now = (LOCK + 97) * 1000;
  const base = { tBTCUSD: 100_000, tETHUSD: 3_000, tSOLUSD: 150 };
  const mult = { tBTCUSD: 1, tETHUSD: 1, tSOLUSD: 1 };
  let mode = {}; // symbol -> 'few' | '429' | 'error'
  let urls = [];
  const fetchFn = async (url) => {
    urls.push(url.replace('https://api-pub.bitfinex.com/v2/trades/', ''));
    const sym = /trades\/(t\w+)\//.exec(url)[1];
    const p = base[sym] * mult[sym];
    const date = new Headers({ date: new Date(now).toUTCString() });
    if (mode[sym] === '429') return { ok: false, status: 429, json: async () => ['error', 11010, 'ratelimit: error'], headers: date };
    if (mode[sym] === 'error') return { ok: true, status: 200, json: async () => ['error', 10020, 'symbol: invalid'], headers: date };
    const start = Number(/start=(\d+)/.exec(url)?.[1] ?? NaN);
    let body;
    if (/limit=10000/.test(url)) {
      const n = mode[sym] === 'few' ? 2 : 5;
      body = Array.from({ length: n }, (_, i) => [i, start + 1000 * (i + 1), 1, p * (1 + (i - 2) / 1000)]);
    } else if (/sort=1&start=/.test(url)) body = [[1, start + 500, 1, p]];
    else body = [[1, now - 1000, 1, p]];
    return { ok: true, status: 200, json: async () => body, headers: date };
  };
  const prices = createExchangePrices({ fetchFn, nowMs: () => now });
  const out = [];
  const show = (q) => ({ price: String(q.price), usd: q.usd, decimals: q.decimals, source: q.source, method: q.method, trades: q.trades, windowFrom: q.windowFrom, windowTo: q.windowTo, tradeAt: q.tradeAt, quotedAt: q.quotedAt,
    legs: q.legs?.map((l) => ({ ...l })) });
  async function step(name, market, opts, advance = 6) {
    urls = [];
    let r;
    try { r = { ok: true, ...show(await prices.quote(market, opts)) }; } catch (e) { r = { ok: false, error: e.message, final: e.final ?? null }; }
    out.push({ name, ...r, urls });
    now += advance * 1000;
  }
  await step('ETH/BTC start', 'ETH/BTC 1h', { firstTradeAfter: LOCK + 2 });
  await step('BTC 5m start right after (5 s gap)', 'BTC/USD 5m', { firstTradeAfter: LOCK + 2 });
  await step('BTC 5m start', 'BTC/USD 5m', { firstTradeAfter: LOCK + 2 });
  await step('ETH 5m start', 'ETH/USD 5m', { firstTradeAfter: LOCK + 2 });
  await step('SOL 5m start (single trade)', 'SOL/USD 5m', { firstTradeAfter: LOCK + 2 });
  await step('SOL latest', 'SOL/USD 5m', {});
  await step('SOL latest again (cache)', 'SOL/USD 5m', {});
  await step('ETH 5m end, window not over', 'ETH/USD 5m', { endsAt: LOCK + 300 });
  now = (LOCK + 300 - 60 + 3) * 1000;
  await step('ETH 5m end', 'ETH/USD 5m', { endsAt: LOCK + 300 });
  mult.tBTCUSD = 1.3;
  await step('BTC 5m end, 30% jump', 'BTC/USD 5m', { endsAt: LOCK + 300 });
  now = (LOCK + 3600 - 60 + 3) * 1000;
  await step('ETH/BTC end, BTC leg 30% jump', 'ETH/BTC 1h', { endsAt: LOCK + 3600 });
  mult.tBTCUSD = 1; mode = { tETHUSD: 'few' };
  await step('ETH 1h start, too few trades', 'ETH/USD 1h', { firstTradeAfter: LOCK + 3600 + 2 - 3600 });
  mode = { tBTCUSD: '429' };
  await step('BTC 1h end, rate limited', 'BTC/USD 1h', { endsAt: LOCK + 3600 });
  mode = { tETHUSD: '429' };
  await step('ETH/BTC end, ETH leg rate limited', 'ETH/BTC 1h', { endsAt: LOCK + 3600 });
  mode = { tETHUSD: 'error' };
  await step('ETH/BTC end, ETH leg error answer', 'ETH/BTC 1h', { endsAt: LOCK + 3600 });
  mode = {}; mult.tETHUSD = 1.01;
  await step('ETH/BTC end', 'ETH/BTC 1h', { endsAt: LOCK + 3600 });
  return out;
}

test('as before: ETH/BTC and the Up or Down markets give exactly the answers, errors and requests of the code before the fixes', async () => {
  const expected = JSON.parse(fs.readFileSync(new URL('./asBefore.fixture.json', import.meta.url), 'utf8'));
  const got = JSON.parse(JSON.stringify(await asBeforeScenario()));
  assert.equal(got.length, expected.length);
  for (let i = 0; i < got.length; i++) assert.deepEqual(got[i], expected[i], expected[i].name);
  // the fixture covers prices, the jump check, refusals and the one-coin-after-the-other order of ETH/BTC
  assert.ok(expected.some((s) => /over 20%/.test(s.error ?? '')));
  const ethFailed = expected.find((s) => s.name === 'ETH/BTC end, ETH leg rate limited');
  assert.ok(ethFailed.urls.every((u) => u.startsWith('tETHUSD')), 'BTC is not asked once ETH failed');
});
