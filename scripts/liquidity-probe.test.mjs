// node --test scripts/liquidity-probe.test.mjs
// The SOL / HYPE liquidity probe: reading each exchange's answer, counting trades in the runner's windows, the gap between
// exchanges, one sample against fakes (no network), and the summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseArgs, SOURCES, NotListed, windowStats, spreadBps, coinEntry, summarize, summaryText, sample, parseLog, percentile,
  DEFAULT_FILE, EXCHANGES, PAIRS, MIN_TRADES, WINDOW_SECONDS, SETTLE_SEC,
} from './liquidity-probe.mjs';
import { WINDOWS } from '../runner/exchangePrices.mjs';

const CLOSE = 1_800_000_000; // a window close, unix seconds
const at = (secBeforeClose, price) => ({ ms: (CLOSE - secBeforeClose) * 1000, price });

test('the command line: one sample by default, --every at least 60 s, --summary with --days, nothing else', () => {
  assert.deepEqual(parseArgs([]), { every: 0, summary: false, days: null, file: DEFAULT_FILE, error: null });
  assert.equal(parseArgs(['--every', '60']).every, 60);
  assert.match(parseArgs(['--every', '30']).error, /at least 60/);
  assert.match(parseArgs(['--days']).error, /needs a value/);
  assert.match(parseArgs(['--days', '0']).error, /number above 0/);
  assert.equal(parseArgs(['--summary', '--days', '7']).days, 7);
  assert.match(parseArgs(['--summary', '--every', '60']).error, /cannot be used together/);
  assert.match(parseArgs(['--send']).error, /unknown argument/);
});

test("the windows and the minimum are the runner's", () => {
  assert.deepEqual(WINDOW_SECONDS, [WINDOWS['BTC/USD'].seconds, WINDOWS['ETH/USD'].seconds]); // 60 s and 90 s
  assert.equal(MIN_TRADES, WINDOWS['BTC/USD'].minTrades);
  assert.equal(MIN_TRADES, WINDOWS['ETH/USD'].minTrades);
  assert.deepEqual(EXCHANGES, ['bitfinex', 'coinbase', 'kraken', 'bitstamp']);
  assert.deepEqual(Object.keys(PAIRS), ['SOL', 'HYPE']);
  assert.equal(PAIRS.HYPE.bitfinex, 'tHYPE:USD'); // Bitfinex's symbol with a colon (docs/PLAN_V3.md)
});

test('a window counts trades from its start up to, not including, its end, and takes the median price', () => {
  const trades = [at(91, 10), at(90, 11), at(60, 12), at(30, 13), at(1, 14), at(0, 99)];
  assert.deepEqual(windowStats(trades, CLOSE - 90, CLOSE), { n: 4, median: 12.5 }); // 90 s: 11, 12, 13, 14 (not 10, not 99)
  assert.deepEqual(windowStats(trades, CLOSE - 60, CLOSE), { n: 3, median: 13 }); // 60 s: 12, 13, 14
  assert.deepEqual(windowStats([], CLOSE - 60, CLOSE), { n: 0, median: null });
});

test('the gap between exchanges: highest minus lowest median over the combined median, in bps; needs 2 exchanges', () => {
  assert.equal(spreadBps([100, 100.1, null], 100.05), 10); // 9.995 bps, to two decimals
  assert.equal(spreadBps([70, 70.7], 70.35), 99.5);
  assert.equal(spreadBps([100, null], 100), null);
  assert.equal(spreadBps([100, 101], 0), null);
});

test("each exchange's answer becomes trades, a not-listed pair is told apart from a failure", () => {
  const FROM = CLOSE - 90;
  // Bitfinex: [[id, ms, amount, price]]
  assert.deepEqual(SOURCES.bitfinex.parse(200, [[1, 5000, 1, 70.1], [2, 6000, -2, 70.2]]), { trades: [{ ms: 5000, price: 70.1 }, { ms: 6000, price: 70.2 }], complete: true });
  assert.throws(() => SOURCES.bitfinex.parse(500, ['error', 10020, 'symbol: invalid']), NotListed);
  assert.throws(() => SOURCES.bitfinex.parse(500, ['error', 11010, 'ratelimit: error']), (e) => !(e instanceof NotListed) && /ratelimit/.test(e.message));
  assert.match(SOURCES.bitfinex.url('tHYPE:USD', FROM, CLOSE), /tHYPE:USD\/hist\?start=1799999910000&end=1799999999999&limit=10000&sort=1/);
  // Coinbase: newest first, ISO times; capped at 1000
  const cb = SOURCES.coinbase.parse(200, [{ time: new Date(CLOSE * 1000).toISOString(), price: '70.3' }, { time: new Date((FROM - 1) * 1000).toISOString(), price: '70.2' }], FROM);
  assert.deepEqual(cb.trades.map((t) => t.price), [70.3, 70.2]);
  assert.equal(cb.complete, true);
  const capped = Array.from({ length: 1000 }, () => ({ time: new Date(CLOSE * 1000).toISOString(), price: '70' }));
  assert.equal(SOURCES.coinbase.parse(200, capped, FROM).complete, false); // 1000 trades that do not reach back to the window's start
  assert.throws(() => SOURCES.coinbase.parse(404, { message: 'NotFound' }, FROM), NotListed);
  // Kraken: { error, result: { <pair>: [[price, volume, time s, ...]], last } }
  assert.deepEqual(SOURCES.kraken.parse(200, { error: [], result: { SOLUSD: [['70.4', '1', 1800000000.5, 'b', 'm', '']], last: '1' } }).trades, [{ ms: 1800000000500, price: 70.4 }]);
  assert.throws(() => SOURCES.kraken.parse(200, { error: ['EQuery:Unknown asset pair'] }), NotListed);
  assert.throws(() => SOURCES.kraken.parse(200, { error: ['EGeneral:Too many requests'] }), (e) => !(e instanceof NotListed));
  // Bitstamp: [{ date "sec", price "..." }]; an unknown pair is HTTP 404 { message: "Not found." }
  assert.deepEqual(SOURCES.bitstamp.parse(200, [{ date: '1800000000', price: '70.5' }]).trades, [{ ms: 1800000000000, price: 70.5 }]);
  assert.throws(() => SOURCES.bitstamp.parse(404, { message: 'Not found.', response_code: '404.003' }), NotListed);
  // bad rows are dropped, never counted
  assert.deepEqual(SOURCES.bitstamp.parse(200, [{ date: 'x', price: '70' }, { date: '1800000000', price: '0' }]).trades, []);
});

test('one coin in a sample: per exchange, combined, the gap, and which exchanges failed or are not listed', () => {
  const e = coinEntry({
    bitfinex: { trades: [at(80, 100), at(50, 100.2)], complete: true },
    coinbase: { trades: [at(70, 100.1), at(40, 100.25), at(10, 100.75)], complete: false },
    kraken: { error: 'timeout' },
    bitstamp: { notListed: 'Bitstamp: HTTP 404' },
  }, CLOSE);
  assert.deepEqual(e.exchanges.bitfinex, { w60: { n: 1, median: 100.2 }, w90: { n: 2, median: 100.1 } });
  assert.deepEqual(e.exchanges.coinbase, { w60: { n: 2, median: 100.5 }, w90: { n: 3, median: 100.25 }, partial: true });
  assert.deepEqual(e.exchanges.kraken, { error: 'timeout' });
  assert.deepEqual(e.exchanges.bitstamp, { notListed: 'Bitstamp: HTTP 404' });
  // combined: every trade of every exchange that answered, one median
  assert.deepEqual(e.combined, { w60: { n: 3, median: 100.25 }, w90: { n: 5, median: 100.2 } });
  assert.deepEqual(e.spreadBps, { w60: spreadBps([100.2, 100.5], 100.25), w90: spreadBps([100.1, 100.25], 100.2) });
  assert.equal(e.spreadBps.w60, 29.93); // (100.5 - 100.2) / 100.25
  assert.deepEqual(e.failed, ['kraken']); // a not-listed pair is not a failure
});

test('a sample never throws: failures and not-listed pairs are logged, and a not-listed pair is not asked again for a while', async () => {
  const asked = [];
  const skip = new Map();
  const deps = {
    nowSec: () => CLOSE + SETTLE_SEC,
    sleep: async () => {},
    skip,
    fetchJson: async (url) => {
      asked.push(url);
      if (url.includes('bitfinex')) return { status: 200, body: [[1, (CLOSE - 30) * 1000, 1, 70], [2, (CLOSE - 20) * 1000, 1, 71], [3, (CLOSE - 10) * 1000, 1, 72]] };
      if (url.includes('coinbase')) throw new Error('fetch failed');
      if (url.includes('kraken')) return { status: 200, body: { error: ['EQuery:Unknown asset pair'] } };
      return { status: 404, body: { message: 'Not found.' } }; // bitstamp
    },
  };
  const e = await sample(deps);
  assert.equal(e.closeSec, CLOSE);
  assert.deepEqual(e.coins.SOL.combined.w60, { n: 3, median: 71 });
  assert.deepEqual(e.coins.SOL.exchanges.coinbase, { error: 'fetch failed' });
  assert.match(e.coins.SOL.exchanges.kraken.notListed, /Unknown asset pair/);
  assert.match(e.coins.HYPE.exchanges.bitstamp.notListed, /Bitstamp/);
  assert.equal(asked.length, 8); // 2 coins x 4 exchanges
  const again = await sample(deps);
  assert.equal(asked.length, 8 + 4); // the 4 not-listed pairs are skipped this time
  assert.match(again.coins.SOL.exchanges.kraken.notListed, /Unknown asset pair/);
});

test('the summary: trades per window, thin windows, gaps, failures, not-listed exchanges', () => {
  const entry = (t, solCounts, gap, failed = false) => ({
    t, iso: new Date(t * 1000).toISOString(),
    coins: {
      SOL: {
        exchanges: {
          bitfinex: { w60: { n: solCounts[0], median: 70 }, w90: { n: solCounts[0] + 1, median: 70 } },
          coinbase: failed ? { error: 'timeout' } : { w60: { n: solCounts[1], median: 70 }, w90: { n: solCounts[1] + 2, median: 70 } },
          kraken: { notListed: 'Kraken: EQuery:Unknown asset pair' },
        },
        combined: { w60: { n: solCounts[0] + (failed ? 0 : solCounts[1]), median: 70 }, w90: { n: 0, median: null } },
        spreadBps: { w60: gap, w90: gap },
        ...(failed ? { failed: ['coinbase'] } : {}),
      },
    },
  });
  const entries = [entry(100, [1, 5], 3), entry(160, [2, 6], 9), entry(220, [4, 0], null, true), entry(280, [0, 9], 20)];
  const s = summarize(entries);
  const sol = s.coins.SOL;
  assert.equal(s.samples, 4);
  assert.equal(sol.failedSamples, 1);
  assert.deepEqual(sol.exchanges.bitfinex.w60, { windows: 4, median: 1, p10: 0, thinPct: 75 }); // 0, 1, 2 under 3; 4 is not
  assert.deepEqual(sol.exchanges.coinbase.w60, { windows: 3, median: 6, p10: 5, thinPct: 0 });
  assert.equal(sol.exchanges.coinbase.failed, 1);
  assert.equal(sol.exchanges.kraken.listed, false);
  assert.match(sol.exchanges.kraken.notListed, /Unknown asset pair/);
  assert.deepEqual(sol.combined.w60, { windows: 4, median: 6, p10: 4, thinPct: 0 }); // 4, 6, 8, 9: the lower middle (nearest rank)
  assert.deepEqual(sol.spread.w60, { windows: 3, median: 9, p95: 20, max: 20 });
  assert.equal(s.coins.HYPE.samples, 0);
  assert.equal(summarize(entries, { sinceSec: 200 }).samples, 2);

  const text = summaryText(s, { days: 7, unreadable: 1 });
  assert.match(text, /last 7 day\(s\)/);
  assert.match(text, /1 unreadable line/);
  assert.match(text, /SOL\/USD \(4 samples, 1 with at least one failed request\)/);
  assert.match(text, /Bitfinex +60 s: typical 1, low 0, under 3 in 75%/);
  assert.match(text, /Kraken +not listed/);
  assert.match(text, /typical 9 bps, 95% under 20 bps, worst 20 bps/);
  assert.match(summaryText(summarize([])), /No samples yet/);
});

test('helpers: percentile and the log reader', () => {
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
  assert.equal(percentile([], 0.5), null);
  assert.deepEqual(parseLog('{"t":1}\nnot json\n\n{"t":2}\n'), { entries: [{ t: 1 }, { t: 2 }], unreadable: 1 });
});
