// node --test runner/alerts.test.mjs
// The phone alerts (runner/alerts.mjs): what triggers each one, and that a problem that lasts never floods the phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  createAlerter, createRefundWatch, createExchangeHealth, createChainlinkWatch, MESSAGES, ALERT_RULES, GAS_LOW_WEI,
  REFUNDS_IN_A_ROW, EXCHANGE_FAIL_MS, CHAINLINK_MAX_AGE_SEC,
} from './alerts.mjs';
import { createExchangePrices } from './exchangePrices.mjs';
import { CFG } from './config.mjs';

const H = 3_600_000;
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alerts-')), 'alerts.json');
function sender() {
  const sent = [];
  return { sent, send: async (title, message) => { sent.push({ title, message }); } };
}

// ---- the rate limiter ----

test('the limits are the agreed ones', () => {
  assert.equal(REFUNDS_IN_A_ROW, 3);
  assert.equal(EXCHANGE_FAIL_MS, 30 * 60_000);
  assert.equal(CHAINLINK_MAX_AGE_SEC, 20 * 3600);
  assert.equal(GAS_LOW_WEI, 10n ** 18n); // 1 USDC
  assert.deepEqual(Object.keys(ALERT_RULES), ['refunds', 'exchange', 'chainlink', 'gas']);
});

test('one thing is sent once per its gap; a suppressed alert is only logged', async () => {
  let now = 0;
  const s = sender();
  const logs = [];
  const alert = createAlerter({ send: s.send, log: (l) => logs.push(l), now: () => now });
  assert.equal(await alert('exchange', 'kraken', 'down'), true);
  now += 5 * H;
  assert.equal(await alert('exchange', 'kraken', 'still down'), false);
  assert.match(logs.at(-1), /not sent again yet, rate limit/);
  now += 1 * H; // 6 h after the first
  assert.equal(await alert('exchange', 'kraken', 'still down'), true);
  assert.equal(s.sent.length, 2);
});

test('each type has a cap over all its things: a wide problem does not send one alert per market', async () => {
  let now = 0;
  const s = sender();
  const alert = createAlerter({ send: s.send, now: () => now });
  for (let id = 0; id < 13; id++) await alert('refunds', `market ${id}`, `market ${id} refunds`);
  assert.equal(s.sent.length, ALERT_RULES.refunds.perTypeMax); // 3, not 13
  now += 6 * H;
  await alert('refunds', 'market 12', 'again');
  assert.equal(s.sent.length, 4);
  // gas: once per 12 hours
  for (let i = 0; i < 20; i++) { await alert('gas', 'runner', 'low'); now += H; }
  assert.equal(s.sent.filter((x) => x.title === ALERT_RULES.gas.title).length, 2);
});

test('a restart (or a crash loop) does not send them again: the times are saved', async () => {
  const file = tmpFile();
  let now = 1_000;
  const first = sender();
  await createAlerter({ send: first.send, now: () => now, stateFile: file })('chainlink', '0xfeed', 'old');
  now += H;
  for (let restart = 0; restart < 5; restart++) {
    const s = sender();
    await createAlerter({ send: s.send, now: () => now, stateFile: file })('chainlink', '0xfeed', 'old');
    assert.equal(s.sent.length, 0, `restart ${restart}`);
  }
  fs.writeFileSync(file, '{ damaged');
  const fresh = sender();
  await createAlerter({ send: fresh.send, now: () => now, stateFile: file })('chainlink', '0xfeed', 'old');
  assert.equal(fresh.sent.length, 1); // a damaged file starts empty, never blocks alerts for ever
  await assert.rejects(createAlerter({ send: fresh.send })('nope', 'x', 'y'), /unknown alert type/);
});

// ---- 3 refunds in a row ----

const ROUND = 300;
const market = (id, rounds, nextRound) => ({ id, name: `M${id} 5m`, roundLength: ROUND, startOffset: 0, nextRound, rounds });
const two = (state) => ({ state, up: 1_000_000, down: 1_000_000 });
const one = (state) => ({ state, up: 1_000_000, down: 0 });

test('refunds: one-sided refunds (the normal case on quiet markets) never count', () => {
  const watch = createRefundWatch();
  const rounds = Object.fromEntries(Array.from({ length: 12 }, (_, j) => [j, one('Refunded')]));
  assert.deepEqual(watch([market(0, rounds, 12)], 12 * ROUND, CFG.settleWindow), []);
});

test('refunds: three two-sided refunds in a row alert once; a settled round breaks the streak; one-sided rounds in between do not', () => {
  const watch = createRefundWatch();
  const rounds = { 0: two('Refunded'), 1: two('Refunded'), 2: two('SettledUp'), 3: two('Refunded'), 4: one('Refunded'), 5: two('Refunded'), 6: { up: 0, down: 0, state: 'Unsettled' }, 7: two('Refunded') };
  const out = watch([market(0, rounds, 8)], 8 * ROUND, CFG.settleWindow);
  assert.deepEqual(out, [{ marketId: 0, name: 'M0 5m', rounds: [3, 5, 7] }]);
  // the same snapshot again, and a 4th refund: no second alert for the same streak
  assert.deepEqual(watch([market(0, rounds, 8)], 8 * ROUND, CFG.settleWindow), []);
  assert.deepEqual(watch([market(0, { ...rounds, 8: two('Refunded') }, 9)], 9 * ROUND, CFG.settleWindow), []);
  // a settled round ends it; three more refunds alert again
  const later = { 9: two('SettledDown'), 10: two('Refunded'), 11: two('Refunded'), 12: two('Refunded') };
  assert.deepEqual(watch([market(0, later, 13)], 13 * ROUND, CFG.settleWindow), [{ marketId: 0, name: 'M0 5m', rounds: [10, 11, 12] }]);
});

test('refunds: a two-sided round never settled counts once its settle window is over; before that the walk waits', () => {
  const watch = createRefundWatch();
  const rounds = { 0: two('Refunded'), 1: two('Refunded'), 2: two('Unsettled') };
  const end2 = 3 * ROUND;
  assert.deepEqual(watch([market(0, rounds, 3)], end2 + 10, CFG.settleWindow), []); // round 2 may still be settled
  assert.deepEqual(watch([market(0, rounds, 3)], end2 + CFG.settleWindow + 1, CFG.settleWindow), [{ marketId: 0, name: 'M0 5m', rounds: [0, 1, 2] }]);
});

// ---- an exchange failing for 30 minutes ----

test('exchange: at least two failures over 30 minutes with no success; one success clears it', () => {
  let now = 0;
  const h = createExchangeHealth({ now: () => now });
  h.record('kraken', false, 'timeout');
  now += 40 * 60_000;
  assert.deepEqual(h.failing(now), []); // one failure only, however old
  h.record('kraken', false, 'timeout');
  assert.equal(h.failing(now).length, 1);
  assert.equal(h.failing(now)[0].failures, 2);
  h.record('coinbase', false, 'HTTP 500');
  h.record('coinbase', false, 'HTTP 500');
  assert.deepEqual(h.failing(now).map((x) => x.exchange), ['kraken']); // coinbase: not 30 minutes yet
  h.record('kraken', true);
  assert.deepEqual(h.failing(now), []);
});

test('exchange: the price code reports each request; too few trades is not a failure', async () => {
  const seen = [];
  const now = 1_800_000_000_000;
  const bad = createExchangePrices({ nowMs: () => now, onExchangeResult: (...a) => seen.push(a), fetchFn: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
  await assert.rejects(bad.quote('SOL/USD 5m'));
  assert.deepEqual(seen.at(-1).slice(0, 2), ['bitfinex', false]);
  const few = createExchangePrices({
    nowMs: () => now, onExchangeResult: (...a) => seen.push(a),
    fetchFn: async () => ({ ok: true, status: 200, json: async () => [[1, now - 80_000, 1, 59_000]], headers: new Headers({ date: new Date(now).toUTCString() }) }),
  });
  await assert.rejects(few.quote('BTC/USD 5m', { firstTradeAfter: now / 1000 - 100 }), /at least 3 needed/);
  assert.deepEqual(seen.at(-1).slice(0, 2), ['bitfinex', true]);
});

// ---- Chainlink older than 20 hours ----

test('chainlink: the feeds behind every relay (a RatioGuard has two), the old ones reported, at most every 10 minutes', async () => {
  const NOW = 1_800_000_000;
  const chain = {
    '0xRelayBtc.guard': '0xBTC', '0xRelayEthBtc.guard': '0xRatio',
    '0xRatio.numerator': '0xETH', '0xRatio.denominator': '0xBTC',
    '0xBTC.description': 'BTC / USD', '0xETH.description': 'ETH / USD',
    '0xBTC.latestRoundData': [1n, 1n, 0n, BigInt(NOW - 3600), 1n],
    '0xETH.latestRoundData': [1n, 1n, 0n, BigInt(NOW - 21 * 3600), 1n],
  };
  const read = async (a, _abi, fn) => { const k = `${a}.${fn}`; if (!(k in chain)) throw new Error(`execution reverted: ${k}`); return chain[k]; };
  let now = 0;
  const logs = [];
  const watch = createChainlinkWatch({ read, now: () => now, log: (l) => logs.push(l) });
  const old = await watch(['0xRelayBtc', '0xRelayEthBtc', '0xRelayBtc'], NOW);
  assert.deepEqual(old, [{ feed: '0xETH', label: 'ETH / USD', ageSec: 21 * 3600 }]); // BTC is 1 h old; each feed read once
  now += 5 * 60_000;
  assert.deepEqual(await watch(['0xRelayEthBtc'], NOW), []); // not again within 10 minutes
  now += 6 * 60_000;
  chain['0xETH.latestRoundData'] = [1n, 1n, 0n, BigInt(NOW - 60), 1n];
  assert.deepEqual(await watch(['0xRelayEthBtc', '0xRelayMissing'], NOW), []); // updated; a relay that cannot be read is skipped
  assert.ok(logs.some((l) => /could not read the guard of relay 0xRelayMissing/.test(l)));
});

// ---- no spam on today's markets ----

test('a whole quiet day on today\'s markets: no alert at all; a whole day of low gas or a dead exchange: a handful, not hundreds', async () => {
  let nowMs = 0;
  const s = sender();
  const alert = createAlerter({ send: s.send, now: () => nowMs });
  const watch = createRefundWatch();
  const health = createExchangeHealth({ now: () => nowMs });
  // 13 markets, every 5-minute pass for 24 hours, rounds one-sided or empty (as today), gas fine, Bitfinex answering
  for (let pass = 0; pass < 288; pass++) {
    nowMs = pass * 5 * 60_000;
    const markets = Array.from({ length: 13 }, (_, id) => market(id, { [pass]: pass % 3 ? one('Refunded') : { up: 0, down: 0, state: 'Unsettled' } }, pass + 1));
    for (const x of watch(markets, nowMs / 1000, CFG.settleWindow)) await alert('refunds', `market ${x.marketId}`, MESSAGES.refunds(x));
    health.record('bitfinex', true);
    for (const x of health.failing()) await alert('exchange', x.exchange, MESSAGES.exchange(x, nowMs));
  }
  assert.equal(s.sent.length, 0, 'a quiet day sends nothing');
  // the same day with the gas under 1 USDC and Bitfinex failing every pass
  for (let pass = 0; pass < 288; pass++) {
    nowMs = (288 + pass) * 5 * 60_000;
    health.record('bitfinex', false, 'HTTP 503');
    for (const x of health.failing()) await alert('exchange', x.exchange, MESSAGES.exchange(x, nowMs));
    await alert('gas', 'runner', MESSAGES.gas(5n * 10n ** 17n));
  }
  assert.equal(s.sent.filter((x) => x.title === ALERT_RULES.gas.title).length, 2); // every 12 hours
  assert.equal(s.sent.filter((x) => x.title === ALERT_RULES.exchange.title).length, 4); // every 6 hours
});

test('the messages are plain words, with no em dashes', () => {
  const texts = [
    MESSAGES.refunds({ name: 'SOL/HYPE 1h', rounds: [1, 2, 3] }),
    MESSAGES.exchange({ exchange: 'kraken', sinceMs: 0, failures: 4, detail: 'timeout' }, 45 * 60_000),
    MESSAGES.chainlink({ label: 'HYPE / USD', feed: '0xHYPE', ageSec: 21 * 3600 }),
    MESSAGES.gas(5n * 10n ** 17n),
  ];
  assert.match(texts[0], /3 rounds in a row with calls on both sides were refunded/);
  assert.match(texts[1], /kraken has failed every price request for 45 minutes/);
  assert.match(texts[2], /last updated 21\.0 hours ago/);
  assert.match(texts[3], /holds 0\.500 USDC, under 1 USDC/);
  for (const t of [...texts, ...Object.values(ALERT_RULES).map((r) => r.title)]) assert.doesNotMatch(t, /—/);
});
