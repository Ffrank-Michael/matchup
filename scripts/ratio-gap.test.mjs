// node --test scripts/ratio-gap.test.mjs
// The Bitfinex vs Chainlink ETH/BTC gap logger: the maths, one sample against fakes (no network), and the summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, chainlinkRatio18, gapBps, makeEntry, percentile, parseLog, summarize, summaryText, sample, DEFAULT_FILE, DEFAULT_FILES, RATIO_BAND_BPS, LEG_BAND_BPS,
  SOLHYPE_BAND_BPS, SOLHYPE_RULES, refundKind, makeSolHypeEntry, sampleSolHype, gapStats, summarizeSolHype, summaryTextSolHype } from './ratio-gap.mjs';
import { ratio18 } from '../runner/pairs.mjs';
import { ratioBandBps, COINS, PLANNED_RATIO } from './markets.mjs';
import { multiMedian } from '../runner/multiMedian.mjs';

const NOW = 1_800_000_000;

test('the command line: one sample by default, --every at least 60 s, --summary with --days, nothing else', () => {
  assert.deepEqual(parseArgs([]), { pair: 'ethbtc', every: 0, summary: false, days: null, file: DEFAULT_FILE, error: null });
  assert.equal(parseArgs(['--every', '300']).every, 300);
  assert.match(parseArgs(['--every', '10']).error, /at least 60/);
  assert.match(parseArgs(['--every']).error, /needs a value/);
  assert.match(parseArgs(['--every', 'x']).error, /number above 0/);
  assert.deepEqual([parseArgs(['--summary', '--days', '7']).summary, parseArgs(['--summary', '--days', '7']).days], [true, 7]);
  assert.match(parseArgs(['--summary', '--every', '300']).error, /cannot be used together/);
  assert.match(parseArgs(['--send']).error, /unknown argument/);
});

test('the bands it compares with are the deployed ones', () => {
  assert.equal(RATIO_BAND_BPS, ratioBandBps('ethbtc'));
  assert.equal(LEG_BAND_BPS.eth, COINS.eth.bandBps);
  assert.equal(LEG_BAND_BPS.btc, COINS.btc.bandBps);
});

test('the Chainlink ratio is the RatioGuard maths, and equals the runner ratio for the same prices', () => {
  const eth = 3_000n * 10n ** 8n, btc = 100_000n * 10n ** 8n;
  assert.equal(chainlinkRatio18(eth, btc), 3n * 10n ** 16n);
  assert.equal(chainlinkRatio18(171_595_000_000n, 6_121_806_200_000n), ratio18(171_595_000_000n, 6_121_806_200_000n));
});

test('gap in basis points: signed, to 0.01 bps', () => {
  assert.equal(gapBps(10_100n, 10_000n), 100);
  assert.equal(gapBps(9_750n, 10_000n), -250);
  assert.equal(gapBps(1_000_123n, 1_000_000n), 1.23);
  assert.equal(gapBps(5n, 5n), 0);
});

// a ratio quote in the shape runner/exchangePrices.mjs returns
const quote = (ethUsd, btcUsd) => {
  const e = BigInt(Math.round(ethUsd * 1e8)), b = BigInt(Math.round(btcUsd * 1e8));
  return { price: ratio18(e, b), legs: [{ pair: 'ETH/USD', usd: ethUsd, price: String(e), trades: 40 }, { pair: 'BTC/USD', usd: btcUsd, price: String(b), trades: 90 }] };
};
const cl = (ethUsd, btcUsd, ethAge = 600, btcAge = 60) => ({
  eth: { answer: BigInt(Math.round(ethUsd * 1e8)), updatedAt: BigInt(NOW - ethAge) },
  btc: { answer: BigInt(Math.round(btcUsd * 1e8)), updatedAt: BigInt(NOW - btcAge) },
});

test('one entry: the ratio gap, each coin\'s gap and each Chainlink age', () => {
  const e = makeEntry(NOW, quote(3030, 100_000), cl(3000, 100_000));
  assert.equal(e.t, NOW);
  assert.equal(e.gapBps, 100); // ETH 1% above Chainlink, BTC equal: the ratio is 1% above
  assert.equal(e.eth.gapBps, 100);
  assert.equal(e.btc.gapBps, 0);
  assert.equal(e.eth.chainlinkAgeSec, 600);
  assert.equal(e.btc.chainlinkAgeSec, 60);
  assert.equal(e.eth.trades, 40);
  assert.equal(e.bitfinex, 0.0303);
  assert.equal(e.chainlink, 0.03);
  assert.doesNotThrow(() => JSON.stringify(e)); // no BigInt left in the line
});

test('a sample asks for an end price whose windows closed 3 s ago, and logs an error instead of crashing', async () => {
  let asked;
  const ok = await sample({ nowSec: () => NOW + 0.7, endMargin: 60, settleSec: 2, quote: async (endsAt) => { asked = endsAt; return quote(3000, 100_000); }, readChainlink: async () => cl(3000, 100_000) });
  assert.equal(asked, NOW - 3 + 60); // the windows close at endsAt - endMargin = now - 3
  assert.equal(ok.gapBps, 0);
  const bad = await sample({ nowSec: () => NOW, endMargin: 60, settleSec: 2, quote: async () => { throw new Error('only 2 ETH/USD trades'); }, readChainlink: async () => assert.fail('not read') });
  assert.deepEqual(bad, { t: NOW, iso: new Date(NOW * 1000).toISOString(), error: 'only 2 ETH/USD trades' });
});

test('percentile and the log reader', () => {
  assert.equal(percentile([], 0.5), null);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
  assert.equal(percentile([1, 2, 3, 4], 0.95), 4);
  const { entries, unreadable } = parseLog('{"t":1}\n\nnot json\n{"t":2}\n');
  assert.deepEqual(entries.map((e) => e.t), [1, 2]);
  assert.equal(unreadable, 1);
});

test('the summary: the largest gap by size with its sign and time, the typical gap, counts against the band, failures', () => {
  const at = (i) => NOW + i * 300;
  const entries = [
    makeEntry(at(0), quote(3003, 100_000), cl(3000, 100_000)),   // +10 bps
    makeEntry(at(1), quote(2985, 100_000), cl(3000, 100_000)),   // -50 bps
    makeEntry(at(2), quote(3000, 100_000), cl(3000, 100_000)),   // 0
    makeEntry(at(3), quote(3000, 96_200), cl(3000, 100_000)),    // BTC 3.8% low: ratio about +395 bps, over the band
    { t: at(4), iso: new Date(at(4) * 1000).toISOString(), error: 'Bitfinex answered HTTP 429' },
  ];
  const s = summarize(entries);
  assert.equal(s.samples, 4);
  assert.equal(s.failed, 1);
  assert.ok(s.ratio.maxAbs > 390 && s.ratio.maxAbs < 400);
  assert.equal(s.ratio.maxAt, entries[3].iso);
  assert.ok(s.ratio.maxSigned > 0);
  assert.equal(s.ratio.median, 10);
  assert.equal(s.ratio.overBand, 1);
  assert.equal(s.ratio.overHalfBand, 1);
  assert.equal(s.btc.overBand, 1); // 380 bps against the BTC relay's 100
  assert.equal(s.eth.maxAbs, 50);
  assert.equal(s.oldestChainlinkSec.eth, 600 + 3 * 300); // the fake Chainlink time stays put while the samples move on

  const recent = summarize(entries, { sinceSec: at(2) });
  assert.equal(recent.samples, 2);
  assert.equal(recent.failed, 1);

  const text = summaryText(s, { days: 7 });
  assert.match(text, /last 7 day\(s\)/);
  assert.match(text, /4 samples from .* 1 failed/);
  assert.match(text, /ETH\/BTC +max 39\d\.\d\d \(\+39\d\.\d\d at /);
  assert.match(text, /typical \(median\) 10\.00/);
  assert.match(text, /band 250: over half of it 1 time\(s\), over it 1 time\(s\)/);
});

test('the summary of a log with no good sample says so', () => {
  const s = summarize([{ t: NOW, iso: 'x', error: 'down' }]);
  assert.equal(s.samples, 0);
  assert.match(summaryText(s), /No good samples yet \(1 failed\)/);
});

// ---------------------------------------------------------------- SOL vs HYPE ----------------------------------------------------

test('--pair: ethbtc by default (same file as before), solhype with its own log file, --file still wins, nothing else', () => {
  assert.equal(parseArgs(['--every', '300']).file, DEFAULT_FILE);
  const s = parseArgs(['--pair', 'solhype', '--summary', '--days', '7']);
  assert.deepEqual([s.pair, s.summary, s.days, s.file, s.error], ['solhype', true, 7, DEFAULT_FILES.solhype, null]);
  assert.notEqual(DEFAULT_FILES.solhype, DEFAULT_FILE);
  assert.match(parseArgs(['--pair', 'solhype', '--file', 'x.jsonl']).file, /x\.jsonl$/);
  assert.match(parseArgs(['--pair', 'solbtc']).error, /--pair must be one of: ethbtc, solhype/);
  assert.match(parseArgs(['--pair']).error, /needs a value/);
});

test('the SOL/HYPE rule is the one asked for: 90 s, 5 trades per exchange, 2 exchanges, 75 bps (25 bps with only 2 exchanges), four exchanges; band 250 bps', () => {
  for (const pair of ['SOL/USD', 'HYPE/USD']) {
    const r = SOLHYPE_RULES[pair];
    assert.deepEqual([r.seconds, r.minPerExchange, r.minExchanges, r.outlierBps, r.twoExchangeBps], [90, 5, 2, 75, 25]);
    assert.deepEqual([...r.sources].sort(), ['bitfinex', 'bitstamp', 'coinbase', 'kraken']);
  }
  assert.equal(SOLHYPE_BAND_BPS, PLANNED_RATIO.solhype.bandBps);
  assert.equal(SOLHYPE_BAND_BPS, 250);
});

const RULE = SOLHYPE_RULES['SOL/USD'];
const TO = NOW - RULE.settleSec - 1, FROM = TO - RULE.seconds;
// trades at `price` (or a list of prices), inside the window
/** five trades at one price: the rule needs at least 5 per exchange */
const five = (price) => Array(5).fill(price);
const trades = (prices) => ({ trades: [].concat(prices).map((price, i) => ({ ms: (FROM + 1 + i) * 1000, price })), complete: true });
const book = (spec) => ({ bitfinex: { trades: [], complete: true }, coinbase: { trades: [], complete: true }, kraken: { trades: [], complete: true }, bitstamp: { trades: [], complete: true }, ...spec });
const usd8 = (usd, age = 600) => ({ answer: BigInt(Math.round(usd * 1e8)), updatedAt: BigInt(NOW - age) });
const mm = (spec) => multiMedian(book(spec), FROM, TO, RULE);

test('a priced SOL/HYPE sample: ratio from 8-decimal legs (as the runner), gap to Chainlink, each leg gap and exchanges', () => {
  const r = {
    sol: mm({ coinbase: trades(five(200)), kraken: trades(five(200)), bitfinex: trades([201]) }),
    hype: mm({ coinbase: trades(five(40.4)), kraken: trades(five(40.4)) }),
  };
  const e = makeSolHypeEntry(NOW, FROM, TO, r, { sol: usd8(200), hype: usd8(40) });
  assert.equal(e.pair, 'SOL/HYPE');
  assert.equal(e.refund, false);
  assert.equal(e.ours, 200 / 40.4);
  assert.equal(e.chainlink, 5);
  assert.equal(e.gapBps, gapBps(ratio18(20_000_000_000n, 4_040_000_000n), 5n * 10n ** 18n)); // about -99 bps: HYPE 1% high
  assert.ok(e.gapBps < -98 && e.gapBps > -100);
  assert.equal(e.sol.gapBps, 0);
  assert.equal(e.hype.gapBps, 100);
  assert.deepEqual(e.sol.used.sort(), ['coinbase', 'kraken']);
  assert.match(e.sol.exchanges.bitfinex.why, /only 1 trade/);
  assert.equal(e.hype.chainlinkAgeSec, 600);
  assert.deepEqual([e.windowFrom, e.windowTo], [FROM, TO]);
  assert.doesNotThrow(() => JSON.stringify(e));
});

test('no price: logged as a refund with the leg, the rule\'s reason, the kind, and whether it was final', () => {
  const r = {
    sol: mm({ coinbase: trades(five(200)), kraken: trades(five(200)) }),
    hype: mm({ coinbase: trades(five(40)), kraken: trades([40]), bitstamp: { error: 'HTTP 502' } }),
  };
  const e = makeSolHypeEntry(NOW, FROM, TO, r, { sol: usd8(200), hype: usd8(40) });
  assert.equal(e.refund, true);
  assert.equal(e.gapBps, null);
  assert.equal(e.ours, null);
  assert.equal(e.chainlink, 5);
  assert.equal(e.sol.ok, true);
  assert.equal(e.why.length, 1);
  assert.equal(e.why[0].leg, 'HYPE');
  assert.match(e.why[0].reason, /only 1 exchange with at least 5 trades/);
  assert.equal(e.why[0].final, false); // Bitstamp failed: the runner would have asked again
  assert.match(e.why[0].kind, /^too few exchanges with enough trades, while an exchange failed/);

  const split = makeSolHypeEntry(NOW, FROM, TO, { sol: mm({ coinbase: trades(five(200)), kraken: trades(five(202)) }), hype: r.sol }, { sol: usd8(200), hype: usd8(200) });
  assert.equal(split.why[0].leg, 'SOL');
  assert.equal(split.why[0].final, true);
  assert.equal(split.why[0].kind, 'the exchanges disagree (outlier limit)');
});

test('refund kinds', () => {
  assert.equal(refundKind('only 0 exchanges with at least 2 trades (at least 2 needed)', true), 'too few exchanges with enough trades');
  assert.equal(refundKind('the exchanges disagree: 63.2 bps apart (at most 50)', true), 'the exchanges disagree (outlier limit)');
  assert.equal(refundKind('something new', true), 'something new');
});

test('a SOL/HYPE sample asks every exchange for both legs over the same closed window, then Chainlink; an RPC failure is logged', async () => {
  const asked = [];
  const market = { 'SOL/USD': book({ coinbase: trades(five(200)), kraken: trades(five(200)) }), 'HYPE/USD': book({ coinbase: trades(five(40)), kraken: trades(five(40)) }) };
  const deps = {
    nowSec: () => NOW + 0.4, rules: SOLHYPE_RULES,
    readTrades: async (ex, pair, f, t) => { asked.push(`${pair} ${ex} ${f}-${t}`); return market[pair][ex]; },
    readChainlink: async () => ({ sol: usd8(200), hype: usd8(40) }),
  };
  const e = await sampleSolHype(deps);
  assert.equal(e.gapBps, 0);
  assert.equal(asked.length, 8);
  assert.ok(asked.every((a) => a.endsWith(`${FROM}-${TO}`)));
  assert.equal(TO, NOW - RULE.settleSec - 1);
  const bad = await sampleSolHype({ ...deps, readChainlink: async () => { throw new Error('RPC down'); } });
  assert.deepEqual(bad, { t: NOW, iso: new Date(NOW * 1000).toISOString(), pair: 'SOL/HYPE', error: 'RPC down' });
});

test('gap statistics: typical, 95%, 99%, worst by size with its sign', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ gap: i % 2 ? i + 1 : -(i + 1), iso: `t${i}` })); // 1..100 bps
  const g = gapStats(items, 250);
  assert.deepEqual([g.n, g.median, g.p95, g.p99, g.maxAbs, g.maxSigned, g.maxAt], [100, 50, 95, 99, 100, 100, 't99']);
  assert.equal(g.overHalfBand, 0);
  assert.equal(gapStats([]), null);
});

test('the SOL/HYPE summary: gaps over priced samples, how often no price and why, which exchanges counted; ETH/BTC lines ignored', () => {
  const at = (i) => NOW + i * 120;
  const ok = (sol, hype, i) => ({ ...makeSolHypeEntry(at(i), FROM, TO, { sol: mm({ coinbase: trades(five(sol)), kraken: trades(five(sol)) }), hype: mm({ coinbase: trades(five(hype)), kraken: trades(five(hype)) }) }, { sol: usd8(200), hype: usd8(40) }), t: at(i), iso: new Date(at(i) * 1000).toISOString() });
  const thin = (i) => ({ ...makeSolHypeEntry(at(i), FROM, TO, { sol: mm({ coinbase: trades(five(200)), kraken: trades(five(200)) }), hype: mm({ coinbase: trades(five(40)) }) }, { sol: usd8(200), hype: usd8(40) }), t: at(i), iso: new Date(at(i) * 1000).toISOString() });
  const entries = [
    ok(200, 40, 0),                 // 0
    ok(200.2, 40, 1),               // +10 bps
    ok(200, 40.2, 2),               // about -50 bps
    thin(3),                        // HYPE: one exchange only
    { t: at(4), iso: 'x', pair: 'SOL/HYPE', error: 'RPC down' },
    makeEntry(at(5), quote(3000, 100_000), cl(3000, 100_000)), // an ETH/BTC line in the same file is not counted
  ];
  const s = summarizeSolHype(entries);
  assert.deepEqual([s.samples, s.failed, s.priced, s.refunds, s.notFinal], [4, 1, 3, 1, 0]);
  assert.deepEqual(s.byKind, [['HYPE: too few exchanges with enough trades', 1]]);
  assert.equal(s.ratio.median, 10);
  assert.ok(s.ratio.maxAbs > 49 && s.ratio.maxAbs < 50 && s.ratio.maxSigned < 0);
  assert.equal(s.legs.hype.noPrice, 1);
  assert.deepEqual(s.legs.hype.counted.coinbase, { counted: 4, of: 4 });
  assert.deepEqual(s.legs.hype.counted.kraken, { counted: 3, of: 4 });
  assert.deepEqual(s.legs.hype.counted.bitfinex, { counted: 0, of: 4 });

  const text = summaryTextSolHype(s, { days: 7 });
  assert.match(text, /last 7 day\(s\)/);
  assert.match(text, /Rule: 90 s windows, at least 5 trades per exchange, at least 2 exchanges, outlier limit 75 bps, 25 bps with only 2 exchanges;/);
  assert.match(text, /4 samples from .*; 1 failed/);
  assert.match(text, /No price \(the round would refund\): 1 of 4 \(25%\)\./);
  assert.match(text, /HYPE: too few exchanges with enough trades: 1 \(25%\)/);
  assert.match(text, /SOL\/HYPE +typical \(median\) 10\.00, 95% under 49\.\d\d, 99% under 49\.\d\d, worst 49\.\d\d \(-49\.\d\d at /);
  assert.match(text, /band 250: over half of it 0 time\(s\), over it 0 time\(s\) \(3 priced\)/);
  assert.match(text, /HYPE\/USD exchanges that counted: .*Coinbase 100%.*Kraken 75%/);

  const none = summarizeSolHype([{ t: NOW, iso: 'x', pair: 'SOL/HYPE', error: 'down' }]);
  assert.match(summaryTextSolHype(none), /No good samples yet \(1 failed\)/);
});
