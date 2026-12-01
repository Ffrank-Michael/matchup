// node --test runner/candles.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCandles } from './candles.mjs';

const NOW = Date.parse('2026-10-26T12:30:30Z');
// newest first, like Bitfinex: [time_ms, open, close, high, low, volume]
const makeAnswer = (n, endMs = NOW) => Array.from({ length: n }, (_, i) => {
  const t = Math.floor(endMs / 60_000) * 60_000 - i * 60_000;
  return [t, 100 + i, 101 + i, 102, 99, 1];
});
const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const setup = (answer, opts = {}) => {
  const calls = [];
  const fetchFn = async (url) => { calls.push(url); return typeof answer === 'function' ? answer() : answer; };
  return { candles: createCandles({ fetchFn, nowMs: () => NOW, ...opts }), calls };
};

test('asks for the right coin and gives 120 finished candles, oldest first, without the running minute', async () => {
  const { candles, calls } = setup(ok(makeAnswer(124)));
  const got = await candles.get('BTC/USD');
  assert.equal(calls[0], 'https://api-pub.bitfinex.com/v2/candles/trade:1m:tBTCUSD/hist?limit=124');
  assert.equal(got.length, 120);
  assert.ok(got.every((c, i) => i === 0 || c.time === got[i - 1].time + 60));
  // the minute 12:30 is still running at 12:30:30, so the newest finished one is 12:29
  assert.equal(got[got.length - 1].time, Date.parse('2026-10-26T12:29:00Z') / 1000);
  assert.deepEqual(Object.keys(got[0]), ['time', 'open', 'close', 'high', 'low']);
});

test('an answer is reused for 30 seconds', async () => {
  const { candles, calls } = setup(ok(makeAnswer(24)));
  await candles.get('ETH/USD');
  await candles.get('ETH/USD');
  assert.equal(calls.length, 1);
});

test('a failing answer throws, and getAll leaves that coin out instead of making numbers up', async () => {
  const { candles } = setup({ ok: false, status: 429, json: async () => [] });
  await assert.rejects(() => candles.get('BTC/USD'), /HTTP 429/);
  assert.deepEqual(await candles.getAll(['BTC/USD', 'ETH/USD']), {});
  const bad = setup(ok(['error', 10020, 'bad']));
  await assert.rejects(() => bad.candles.get('SOL/USD'), /no usable candles/);
  await assert.rejects(() => bad.candles.get('DOGE/USD'), /no candle source/);
});

test('force skips the saved answer', async () => {
  const { candles, calls } = setup(ok(makeAnswer(24)));
  await candles.get('ETH/USD');
  await candles.get('ETH/USD', { force: true });
  assert.equal(calls.length, 2);
});

// ---- SOL vs HYPE (plan step 9): HYPE candles for the agents' charts ----
import { CANDLE_SYMBOLS, CARRY_FORWARD_SECONDS, ratioCandles } from './candles.mjs';
import { SYMBOLS } from './exchangePrices.mjs';

const NOW9 = 1_800_000_000_000; // ms, on a minute boundary
/** A fake Bitfinex candle answer: one candle for each minute in `minutes` (minutes before now), newest first, at `price`. */
const candleRows = (minutes, price) => minutes.map((m) => [NOW9 - (m + 1) * 60_000, price, price, price, price, 1]).sort((a, b) => b[0] - a[0]);
const fakeCandleFetch = (byPair) => async (url) => {
  const sym = /trade:1m:([^/]+)\/hist/.exec(url)[1];
  const rows = byPair[sym];
  if (!rows) return { ok: false, status: 404, json: async () => [] };
  return { ok: true, status: 200, json: async () => rows };
};

test('HYPE has a candle symbol for the charts, but still no price symbol', () => {
  assert.equal(CANDLE_SYMBOLS['HYPE/USD'], 'tHYPE:USD');
  assert.equal(SYMBOLS['HYPE/USD'], undefined);
  for (const [pair, sym] of Object.entries(SYMBOLS)) assert.equal(CANDLE_SYMBOLS[pair], sym); // the price coins unchanged
  assert.deepEqual(CARRY_FORWARD_SECONDS, { 'HYPE/USD': 1800 });
});

test('a quiet second coin: its last trade fills the minutes after it, for at most the limit, as a flat candle', () => {
  const top = [0, 1, 2, 3, 4, 40].map((m) => ({ time: 6000 + m * 60, open: 72, close: 72 }));
  const bottom = [{ time: 6000, open: 64, close: 64 }, { time: 6000 + 3 * 60, open: 60, close: 66 }];
  assert.deepEqual(ratioCandles(top, bottom).map((c) => c.time), [6000, 6180]); // without carrying: both coins traded only twice
  const carried = ratioCandles(top, bottom, { carryBottomSeconds: 1800 });
  assert.deepEqual(carried.map((c) => c.time), [6000, 6060, 6120, 6180, 6240]); // minute 40 is 37 minutes after HYPE's last trade: left out
  assert.equal(carried[1].open, 72 / 64); // minute 1: HYPE's last close (64), flat
  assert.equal(carried[4].close, 72 / 66); // minute 4: the close of minute 3
});

test('SOL/HYPE candles from a quiet HYPE: enough for the agents; ETH/BTC keeps "both coins traded" only', async () => {
  const everyMinute = Array.from({ length: 130 }, (_, i) => i);
  const c = createCandles({
    nowMs: () => NOW9,
    fetchFn: fakeCandleFetch({
      tSOLUSD: candleRows(everyMinute, 72),
      'tHYPE:USD': candleRows(everyMinute.filter((m) => m % 10 === 0), 64), // a trade every 10 minutes
      tETHUSD: candleRows(everyMinute, 1650),
      tBTCUSD: candleRows(everyMinute.filter((m) => m % 10 === 0), 59000),
    }),
  });
  const solhype = await c.get('SOL/HYPE');
  assert.ok(solhype.length >= 110, `${solhype.length} SOL/HYPE candles`);
  assert.ok(solhype.every((k) => k.close === 72 / 64));
  const ethbtc = await c.get('ETH/BTC');
  assert.ok(ethbtc.length <= 13, `${ethbtc.length} ETH/BTC candles: only the minutes both traded, as before`);
});
