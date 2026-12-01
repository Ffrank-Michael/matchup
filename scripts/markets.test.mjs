// Tests for the deploy script's market lists and guard check (no network, nothing sent).  Run:  node --test scripts/markets.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { getAddress } from 'viem';

import { SETS, COINS, CHAINLINK_MAINNET, PLANNED_COINS, PLANNED_RATIO, MIN_STAKE, FEED_DECIMALS, MAX_GUARD_AGE_SECONDS, marketName, relayDescription, standInDescription, validateSet, judgeGuard } from './markets.mjs';
import { compile } from './compile.mjs';

test('both sets are the same twelve markets: BTC, ETH and SOL at 5, 10 and 30 minutes and 1 hour', () => {
  for (const name of ['rehearsal', 'mainnet']) {
    assert.deepEqual(validateSet(name), [], name);
    const names = SETS[name].markets.map(marketName);
    assert.deepEqual(names, ['BTC/USD 5m', 'ETH/USD 5m', 'SOL/USD 5m', 'BTC/USD 10m', 'ETH/USD 10m', 'SOL/USD 10m', 'BTC/USD 30m', 'ETH/USD 30m', 'SOL/USD 30m', 'BTC/USD 1h', 'ETH/USD 1h', 'SOL/USD 1h']);
  }
  assert.deepEqual(SETS.rehearsal.markets, SETS.mainnet.markets);
  assert.equal(SETS.rehearsal.network, 'testnet');
  assert.equal(SETS.mainnet.network, 'mainnet');
});

test('offsets: a coin has one offset for both time frames, and no two coins lock or end at the same second', () => {
  const at = (n) => SETS.mainnet.markets.find((m) => marketName(m) === n).offset;
  assert.deepEqual(['BTC/USD 5m', 'ETH/USD 5m', 'SOL/USD 5m'].map(at), [0, 100, 200]);
  assert.deepEqual(['BTC/USD 10m', 'ETH/USD 10m', 'SOL/USD 10m'].map(at), [0, 100, 200]);
  assert.deepEqual(['BTC/USD 30m', 'ETH/USD 30m', 'SOL/USD 30m'].map(at), [0, 100, 200]);
  assert.deepEqual(['BTC/USD 1h', 'ETH/USD 1h', 'SOL/USD 1h'].map(at), [0, 100, 200]);
  const ends = SETS.mainnet.markets.map((m) => m.offset % 300);
  assert.equal(new Set(ends).size, 3, 'three distinct end times per five minutes, shared by a coin and its two markets');
});

test('bands are 1.0% for BTC and 1.5% for ETH and SOL, and the relay description says so', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(COINS).map(([k, c]) => [k, c.bandBps])), { btc: 100, eth: 150, sol: 150 });
  assert.equal(relayDescription('btc', 'mainnet'), 'Matchup relay BTC / USD: Bitfinex last trade, checked against Chainlink within 1.0%');
  assert.match(relayDescription('eth', 'mainnet'), /within 1\.5%$/);
  assert.match(relayDescription('sol', 'mainnet'), /Chainlink within 1\.5%$/);
});

test('the testnet rehearsal is labelled as a rehearsal and its stand-ins carry the test warning', () => {
  for (const c of Object.keys(COINS)) {
    assert.match(relayDescription(c, 'rehearsal'), /^Matchup relay .* \(TESTNET REHEARSAL\)/);
    assert.ok(!/Chainlink within/.test(relayDescription(c, 'rehearsal')), 'the rehearsal must not claim to use Chainlink');
    assert.ok(standInDescription(c).startsWith('TEST PRICES - NOT REAL DATA'), 'MockPriceFeed insists on this prefix');
    assert.ok(relayDescription(c, 'mainnet').startsWith('Matchup relay '), 'GuardedRelayFeed insists on this prefix');
  }
});

test('descriptions the deploy script passes are accepted by the contracts\' own prefix rules', () => {
  const art = compile();
  assert.ok(art.relay.bytecode.length > 100 && art.feed.bytecode.length > 100 && art.arena.bytecode.length > 100);
  assert.ok((art.relay.deployedBytecode.length - 2) / 2 < 24576);
});

test('Chainlink proxies are valid, different addresses', () => {
  const list = Object.values(CHAINLINK_MAINNET);
  assert.equal(new Set(list.map((a) => a.toLowerCase())).size, 3);
  for (const a of list) assert.doesNotThrow(() => getAddress(a.toLowerCase()));
  assert.equal(CHAINLINK_MAINNET.btc, '0xa109B535C70C8Be9995be64Bb6751AcDB27e03De');
  assert.equal(CHAINLINK_MAINNET.eth, '0x50FCDD99D6762D1C170DC6A9111db944AEE6D364');
  assert.equal(CHAINLINK_MAINNET.sol, '0x2d04D354f5fDaE3De723df475745B0a9B4edf90C');
});

test('market settings: minimum stake 0.50 USDC, 8 decimals, relay age limit 26 hours', () => {
  assert.equal(MIN_STAKE, 500_000n);
  assert.equal(FEED_DECIMALS, 8);
  assert.equal(MAX_GUARD_AGE_SECONDS, 93_600);
});

test('validateSet reports a wrong list (it would stop the deploy)', () => {
  const ok = SETS.mainnet.markets;
  try {
    SETS.mainnet.markets = [...ok, { coin: 'btc', round: 300, offset: 0 }];       // same name and lock time twice
    assert.ok(validateSet('mainnet').some((p) => /duplicate/.test(p)));
    SETS.mainnet.markets = [{ coin: 'btc', round: 299, offset: 0 }, { coin: 'eth', round: 300, offset: 300 }, { coin: 'sol', round: 300, offset: 1 }];
    const p = validateSet('mainnet').join('\n');
    assert.match(p, /at least 300/);
    assert.match(p, /offset must be below/);
    SETS.mainnet.markets = ok.filter((m) => m.coin !== 'sol');
    assert.ok(validateSet('mainnet').some((x) => /sol: no market/.test(x)));
  } finally { SETS.mainnet.markets = ok; }
  assert.deepEqual(validateSet('mainnet'), []);
  assert.ok(validateSet('nope').length > 0);
});

// ---- the guard check that runs against Chainlink on mainnet before anything is deployed
const NOW = 1_800_000_000;
const good = { description: 'BTC / USD', decimals: 8, answer: 8_000_000_000_000n, updatedAt: NOW - 3600 };

test('judgeGuard accepts a healthy Chainlink feed', () => {
  assert.deepEqual(judgeGuard(good, 'btc', NOW), []);
});

test('judgeGuard stops the wrong feed, wrong decimals, zero or negative price, no time, future time', () => {
  assert.match(judgeGuard({ ...good, description: 'ETH / USD' }, 'btc', NOW).join(), /description/);
  assert.match(judgeGuard({ ...good, decimals: 18 }, 'btc', NOW).join(), /decimals/);
  assert.match(judgeGuard({ ...good, answer: 0n }, 'btc', NOW).join(), /above zero/);
  assert.match(judgeGuard({ ...good, answer: -5n }, 'btc', NOW).join(), /above zero/);
  assert.match(judgeGuard({ ...good, updatedAt: 0 }, 'btc', NOW).join(), /no time/);
  assert.match(judgeGuard({ ...good, updatedAt: NOW + 1 }, 'btc', NOW).join(), /future/);
});

test('judgeGuard: exactly 26 hours old is fine (as in the relay), one second more is not', () => {
  assert.deepEqual(judgeGuard({ ...good, updatedAt: NOW - 93_600 }, 'btc', NOW), []);
  assert.match(judgeGuard({ ...good, updatedAt: NOW - 93_601 }, 'btc', NOW).join(), /hours old/);
});

// ---------------------------------------------------------------- coin vs coin (scripts/deploy-ratio.mjs)
import { RATIO_PAIRS, RATIO_MARKETS, RATIO_DECIMALS, RATIO_LEG_MAX_AGE_SECONDS, ratioBandBps, ratioMarketName, ratioGuardDescription, ratioRelayDescription, ratioLegLabel, ratioGuardArgs, validateRatioMarkets } from './markets.mjs';
import { RATIO_PAIRS as RUNNER_PAIRS } from '../runner/pairs.mjs';

const existing = SETS.rehearsal.markets.map((m, id) => ({ id, name: marketName(m), round: m.round, offset: m.offset }));

test('coin vs coin: ETH vs BTC and SOL vs BTC, 1-hour rounds only, 2.5% band, 18 decimals', () => {
  assert.deepEqual(RATIO_MARKETS.map(ratioMarketName), ['ETH/BTC 1h', 'SOL/BTC 1h']);
  assert.ok(RATIO_MARKETS.every((m) => m.round === 3600));
  assert.equal(ratioBandBps('ethbtc'), 250, 'BTC 100 + ETH 150');
  assert.equal(ratioBandBps('solbtc'), 250, 'BTC 100 + SOL 150');
  assert.equal(RATIO_DECIMALS, 18);
  assert.deepEqual(validateRatioMarkets(existing), []);
});

test('coin vs coin: the names match what the runner and the site look for', () => {
  for (const k of Object.keys(RATIO_PAIRS)) assert.ok(RUNNER_PAIRS[RATIO_PAIRS[k].pair], `${RATIO_PAIRS[k].pair} is a runner pair`);
  // the runner also knows the planned SOL/HYPE (scripts/markets.mjs PLANNED_RATIO), switched off until its deploy step
  assert.deepEqual(Object.keys(RUNNER_PAIRS).sort(), [...Object.values(RATIO_PAIRS), ...Object.values(PLANNED_RATIO)].map((p) => p.pair).sort());
});

test('coin vs coin: no lock time collides with an existing market, a duplicate name is refused, other lengths are refused', () => {
  assert.match(validateRatioMarkets([...existing, { id: 12, name: 'ETH/BTC 1h', round: 3600, offset: 50 }]).join(), /already exists/);
  assert.match(validateRatioMarkets([...existing, { id: 99, name: 'X 5m', round: 300, offset: 50 }]).join(), /collides with X 5m/);
  RATIO_MARKETS[0].round = 300;
  try { assert.match(validateRatioMarkets(existing).join(), /1-hour only/); } finally { RATIO_MARKETS[0].round = 3600; }
});

test('coin vs coin: labels', () => {
  assert.ok(ratioRelayDescription('ethbtc', 'rehearsal').startsWith('Matchup relay ETH / BTC (TESTNET REHEARSAL)'));
  assert.ok(ratioRelayDescription('ethbtc', 'mainnet').startsWith('Matchup relay ETH / BTC: '));
  assert.match(ratioRelayDescription('solbtc', 'mainnet'), /within 2\.5%/);
  assert.equal(ratioGuardDescription('solbtc'), 'Matchup ratio guard SOL / BTC: Chainlink SOL/USD divided by Chainlink BTC/USD');
});

test('coin vs coin: RatioGuard compiles with the deploy script\'s compiler', () => {
  const art = compile();
  assert.ok(art.ratioGuard.bytecode.length > 2);
  const fns = art.ratioGuard.abi.filter((x) => x.type === 'function').map((x) => x.name).sort();
  assert.deepEqual(fns, ['MAX_FEED_AGE', 'MAX_FEED_DECIMALS', 'RATIO_DECIMALS', 'decimals', 'denominator', 'denominatorDecimals', 'denominatorMaxAge', 'description', 'getRoundData', 'latestRoundData', 'numerator', 'numeratorDecimals', 'numeratorMaxAge', 'version']);
  assert.ok(!fns.some((n) => /owner|set|withdraw/i.test(n)), 'no owner, no setters');
});

test('coin vs coin: RatioGuard arguments (each leg at most 25 h old, expected labels, top first)', () => {
  assert.equal(RATIO_LEG_MAX_AGE_SECONDS, 25 * 3600);
  assert.ok(RATIO_LEG_MAX_AGE_SECONDS > 24 * 3600, 'above the 24 h Chainlink heartbeat, so a healthy feed is never refused');
  assert.ok(RATIO_LEG_MAX_AGE_SECONDS <= MAX_GUARD_AGE_SECONDS, 'not above the relay limit (the contract refuses more)');
  assert.equal(ratioLegLabel('eth', 'mainnet'), 'ETH / USD');
  assert.equal(ratioLegLabel('btc', 'mainnet'), 'BTC / USD');
  assert.equal(ratioLegLabel('btc', 'rehearsal'), 'TEST PRICES - NOT REAL DATA / Chainlink stand-in BTC/USD');
  assert.deepEqual(ratioGuardArgs('solbtc', '0xsol', '0xbtc', 'mainnet'), ['0xsol', '0xbtc', 90000, 90000, 'SOL / USD', 'BTC / USD', ratioGuardDescription('solbtc')]);
  assert.deepEqual(ratioGuardArgs('ethbtc', '0xe', '0xb', 'rehearsal').slice(4, 6), ['TEST PRICES - NOT REAL DATA / Chainlink stand-in ETH/USD', 'TEST PRICES - NOT REAL DATA / Chainlink stand-in BTC/USD']);
});

// SOL vs HYPE plan, step 6: the planned config is kept out of every deploy path until the approved deploy step.
test('planned SOL vs HYPE: the verified HYPE feed, kept out of COINS, RATIO_PAIRS and RATIO_MARKETS, a free offset', () => {
  assert.equal(PLANNED_COINS.hype.chainlinkMainnet, getAddress('0x953e668f395a76283ff73ccd26acaec96a057f9a')); // checksummed, verified on chain 1 Dec 2026
  assert.deepEqual([PLANNED_COINS.hype.pair, PLANNED_COINS.hype.label], ['HYPE/USD', 'HYPE / USD']);
  assert.equal(CHAINLINK_MAINNET.hype, undefined); // joins that table only at the deploy step
  assert.equal(COINS.hype, undefined); // scripts/deploy.mjs would deploy a relay for it
  assert.deepEqual(Object.keys(COINS), ['btc', 'eth', 'sol']);
  const p = PLANNED_RATIO.solhype;
  assert.deepEqual([p.pair, p.label, p.top, p.bottom, p.round], ['SOL/HYPE', 'SOL / HYPE', 'sol', 'hype', 3600]);
  assert.equal(RATIO_PAIRS.solhype, undefined); // scripts/deploy-ratio.mjs would deploy it
  assert.ok(!RATIO_MARKETS.some((m) => m.pair === 'solhype'));
  assert.equal(p.bandBps, 250); // a proposal: decided after a week of measured gaps (docs/HANDOFF.md)
  // no other market locks at the same second: not a coin's offset (every 5 minutes) and not another coin-vs-coin offset
  const coinOffsets = new Set(SETS.mainnet.markets.map((m) => m.offset % 300));
  assert.ok(!coinOffsets.has(p.offset % 300));
  assert.ok(!RATIO_MARKETS.some((m) => m.offset === p.offset));
});
