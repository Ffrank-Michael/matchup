// node --test runner/exchanges.test.mjs
// The four public trade readers (runner/exchanges.mjs), on recorded answers. No network.
// Bitfinex and Bitstamp answers were recorded on 1 Dec 2026; Coinbase and Kraken could not be reached from the build PC, so theirs
// follow the documented formats.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXCHANGES, EXCHANGE_SYMBOLS, SOURCES, NotListed, readTrades } from './exchanges.mjs';

const FROM = 1_796_085_800; // a window start, unix seconds
const TO = FROM + 90;

// recorded 1 Dec 2026: GET https://api-pub.bitfinex.com/v2/trades/tSOLUSD/hist?limit=3
const BITFINEX_SOL = [[2020922765, 1796085841445, 0.23927393, 72.161], [2020922764, 1796085840413, 3.72879248, 72.147], [2020922763, 1796085840412, 3.48951854, 72.147]];
// recorded 1 Dec 2026: GET https://api-pub.bitfinex.com/v2/trades/tHYPE:USD/hist?limit=2
const BITFINEX_HYPE = [[2020845491, 1796085309079, 2.73674386, 67.623], [2020845490, 1796085299130, 5.01, 67.623]];
// recorded 1 Dec 2026: GET https://www.bitstamp.net/api/v2/transactions/hypeusd/?time=minute
const BITSTAMP_HYPE = [{ amount: '7.4204', date: '1796085939', price: '67.353', tid: '686097413', type: '1' }, { amount: '7.4186', date: '1796085938', price: '67.374', tid: '686097407', type: '1' }];
// recorded 1 Dec 2026: GET https://www.bitstamp.net/api/v2/transactions/notacoinusd/?time=minute (HTTP 404)
const BITSTAMP_UNKNOWN = { message: 'Not found.', response_code: '404.003' };

test('the exchanges and the two pairs a multi-exchange rule may need', () => {
  assert.deepEqual(EXCHANGES, ['bitfinex', 'coinbase', 'kraken', 'bitstamp']);
  assert.deepEqual(Object.keys(EXCHANGE_SYMBOLS), ['SOL/USD', 'HYPE/USD']);
  assert.equal(EXCHANGE_SYMBOLS['HYPE/USD'].bitfinex, 'tHYPE:USD'); // with a colon (docs/PLAN_V3.md)
  for (const pair of Object.keys(EXCHANGE_SYMBOLS)) for (const ex of EXCHANGES) assert.ok(EXCHANGE_SYMBOLS[pair][ex], `${pair} on ${ex}`);
});

test('Bitfinex: recorded SOL and HYPE answers become trades; the window request is the runner\'s', () => {
  assert.deepEqual(SOURCES.bitfinex.parse(200, BITFINEX_SOL), {
    trades: [{ ms: 1796085841445, price: 72.161 }, { ms: 1796085840413, price: 72.147 }, { ms: 1796085840412, price: 72.147 }],
    complete: true,
  });
  assert.deepEqual(SOURCES.bitfinex.parse(200, BITFINEX_HYPE).trades.map((t) => t.price), [67.623, 67.623]);
  assert.equal(SOURCES.bitfinex.url('tHYPE:USD', FROM, TO), `https://api-pub.bitfinex.com/v2/trades/tHYPE:USD/hist?start=${FROM * 1000}&end=${TO * 1000 - 1}&limit=10000&sort=1`);
  assert.equal(SOURCES.bitfinex.parse(200, Array.from({ length: 10000 }, () => [1, 1, 1, 1])).complete, false); // capped
  // an unknown symbol answers [] with HTTP 200 (recorded for tNOPEUSD): no trades, not "not listed"
  assert.deepEqual(SOURCES.bitfinex.parse(200, []), { trades: [], complete: true });
  assert.throws(() => SOURCES.bitfinex.parse(500, ['error', 10020, 'symbol: invalid']), NotListed);
  assert.throws(() => SOURCES.bitfinex.parse(500, ['error', 11010, 'ratelimit: error']), (e) => !(e instanceof NotListed) && /ratelimit/.test(e.message));
  assert.throws(() => SOURCES.bitfinex.parse(502, { message: 'bad gateway' }), /HTTP 502/);
});

test('Bitstamp: the recorded HYPE answer becomes trades; the recorded 404 is "not listed"', () => {
  assert.deepEqual(SOURCES.bitstamp.parse(200, BITSTAMP_HYPE), { trades: [{ ms: 1796085939000, price: 67.353 }, { ms: 1796085938000, price: 67.374 }], complete: true });
  assert.throws(() => SOURCES.bitstamp.parse(404, BITSTAMP_UNKNOWN), NotListed);
  assert.equal(SOURCES.bitstamp.url('hypeusd'), 'https://www.bitstamp.net/api/v2/transactions/hypeusd/?time=hour'); // the last hour covers any window
  assert.deepEqual(SOURCES.bitstamp.parse(200, [{ date: 'x', price: '70' }, { date: '1800000000', price: '0' }]).trades, []); // bad rows dropped
});

test('Coinbase (documented format): newest first, capped at 1000, 404 is "not listed"', () => {
  const ok = SOURCES.coinbase.parse(200, [{ time: new Date(TO * 1000).toISOString(), price: '70.3', size: '1' }, { time: new Date((FROM - 1) * 1000).toISOString(), price: '70.2', size: '1' }], FROM);
  assert.deepEqual(ok.trades.map((t) => t.price), [70.3, 70.2]);
  assert.equal(ok.complete, true);
  const capped = Array.from({ length: 1000 }, () => ({ time: new Date(TO * 1000).toISOString(), price: '70' }));
  assert.equal(SOURCES.coinbase.parse(200, capped, FROM).complete, false); // 1000 trades that do not reach back to the window's start
  assert.throws(() => SOURCES.coinbase.parse(404, { message: 'NotFound' }, FROM), NotListed);
});

test('Kraken (documented format): result keyed by pair name, unknown pair is "not listed", other errors are failures', () => {
  assert.deepEqual(SOURCES.kraken.parse(200, { error: [], result: { SOLUSD: [['70.4', '1', 1800000000.5, 'b', 'm', '', 1]], last: '1' } }).trades, [{ ms: 1800000000500, price: 70.4 }]);
  assert.throws(() => SOURCES.kraken.parse(200, { error: ['EQuery:Unknown asset pair'] }), NotListed);
  assert.throws(() => SOURCES.kraken.parse(200, { error: ['EGeneral:Too many requests'] }), (e) => !(e instanceof NotListed));
  assert.match(SOURCES.kraken.url('HYPEUSD', FROM), new RegExp(`pair=HYPEUSD&since=${FROM - 1}&count=1000`));
});

test('readTrades never throws: trades, not listed, or the error', async () => {
  const recorded = { status: 200, body: BITFINEX_HYPE };
  assert.equal((await readTrades('bitfinex', 'HYPE/USD', FROM, TO, { fetchJson: async () => recorded })).trades.length, 2);
  assert.match((await readTrades('bitstamp', 'HYPE/USD', FROM, TO, { fetchJson: async () => ({ status: 404, body: BITSTAMP_UNKNOWN }) })).notListed, /Bitstamp/);
  assert.deepEqual(await readTrades('kraken', 'SOL/USD', FROM, TO, { fetchJson: async () => { throw new Error('fetch failed'); } }), { error: 'fetch failed' });
  assert.match((await readTrades('kraken', 'BTC/USD', FROM, TO, { fetchJson: async () => recorded })).notListed, /no symbol/);
});
