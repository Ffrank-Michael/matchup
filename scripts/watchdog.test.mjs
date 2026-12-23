// node --test scripts/watchdog.test.mjs     (no network: a made-up chain and made-up exchanges)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getAddress } from 'viem';
import * as w from './watchdog.mjs';
import { ROOT } from './lib.mjs';

const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'arc-mainnet.json'), 'utf8'));
const P = w.plan(record);
const ZERO = '0x0000000000000000000000000000000000000000';
const EVIL = getAddress('0x00000000000000000000000000000000000000ee');
const USDC1 = 10n ** 18n;
const TX = `0x${'ab'.repeat(32)}`;
const BTC = P.feeds.find((f) => f.coin === 'btc').address;

/** A made-up Arc. NOW is in the middle of rounds; `rounds` maps "market:round" to [up, down, state]. */
const NOW = 1_797_000_150;
function chain(o = {}) {
  const c = { owner: {}, pending: {}, pusher: {}, count: 14, paused: [], gas: 3n * USDC1, rounds: {}, logs: [], latest: 1_000_000n, fail: false, ...o, asked: [] };
  const answer = ({ address, functionName, args }) => {
    if (functionName === 'owner') return c.owner[address] ?? P.owner;
    if (functionName === 'pendingOwner') return c.pending[address] ?? ZERO;
    if (functionName === 'pusher') return c.pusher[address] ?? P.pusher;
    if (functionName === 'marketCount') return BigInt(c.count);
    if (functionName === 'markets') return [BTC, ZERO, 300, 0, 500000n, c.paused.includes(Number(args[0]))];
    const [up, down, state = 0] = c.rounds[`${args[0]}:${args[1]}`] ?? [0n, 0n, 0];
    return [up, down, 0n, 0n, 0n, 0n, state];
  };
  c.pub = {
    getChainId: async () => { if (c.fail) throw new Error('node down'); return 5042; },
    getBlock: async () => ({ number: c.latest, timestamp: BigInt(NOW) }),
    getBalance: async () => c.gas,
    multicall: async ({ contracts }) => contracts.map(answer),
    getLogs: async ({ fromBlock, toBlock }) => { assert.ok(toBlock - fromBlock < 5000n, 'range too big for the public RPC'); c.asked.push([fromBlock, toBlock]); return c.logs.filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock); },
  };
  return c;
}
const log = (eventName, args, address = P.arena, blockNumber = 999_990n, logIndex = 0) => ({ eventName, args, address, blockNumber, transactionHash: TX, logIndex });
const pushed = (answer, guard, at = NOW - 60, address = BTC, block = 999_900n) => log('PriceRelayed', { answer: BigInt(Math.round(answer * 1e8)), guardAnswer: BigInt(Math.round(guard * 1e8)), updatedAt: BigInt(at) }, address, block);
const go = async (c, { state = w.emptyState(), ok = true, getJson = async () => { throw new Error('no exchange'); }, nowMs = NOW * 1000 } = {}) => {
  const phone = [];
  const r = await w.run({ p: P, state, pub: c.pub, getJson, nowMs, send: async (a) => { if (ok) phone.push(a.title); return ok; } });
  return { ...r, phone };
};

test('the plan: the arena, five relays, and the planned new owner from a GitHub variable', () => {
  assert.equal(P.feeds.length, 5);
  assert.equal(P.markets.length, 14);
  assert.equal(w.plan(record, { EXPECTED_OWNER: EVIL }).owner, EVIL);
  assert.equal(w.plan(record, { EXPECTED_OWNER: ' ' }).owner, P.owner);
  assert.throws(() => w.plan(record, { EXPECTED_PUSHER: 'hello' }), /EXPECTED_PUSHER is not an address/);
});

test('all as it should be: silence', async () => {
  const r = await go(chain());
  assert.deepEqual(r.alerts, []);
  assert.equal(r.state.nextBlock, '1000001');
});

test('every contract: a new owner, a proposed owner, a new price sender', async () => {
  for (const address of [P.arena, ...P.feeds.map((f) => f.address)]) {
    assert.deepEqual((await go(chain({ owner: { [address]: EVIL } }))).phone, ['Matchup: OWNER CHANGED']);
    assert.deepEqual((await go(chain({ pending: { [address]: EVIL } }))).phone, ['Matchup: owner is ABOUT TO CHANGE']);
    if (address !== P.arena) assert.deepEqual((await go(chain({ pusher: { [address]: EVIL } }))).phone, ['Matchup: PRICE SENDER CHANGED']);
  }
});

test('a change that was undone before we looked is still seen, through its events, and only once', async () => {
  const c = chain({ logs: [log('PusherChanged', { oldPusher: P.pusher, newPusher: EVIL }, BTC, 999_990n, 1), log('PusherChanged', { oldPusher: EVIL, newPusher: P.pusher }, BTC, 999_995n, 2)] });
  const first = await go(c);
  assert.equal(first.phone.length, 2);
  c.latest += 1200n;
  assert.deepEqual((await go(c, { state: first.state })).phone, []);
});

test('markets created or paused, and fees withdrawn', async () => {
  assert.deepEqual((await go(chain({ count: 15 }))).phone, ['Matchup: market created']);
  assert.deepEqual((await go(chain({ paused: [3] }))).phone, ['Matchup: a market is paused']);
  const r = await go(chain({ logs: [log('FeesWithdrawn', { to: EVIL, amount: 1_250_000n })] }));
  assert.deepEqual(r.phone, ['Matchup: fees withdrawn']);
  assert.match(r.sent[0].message, /1\.25 USDC of fees went to 0x/);
});

test('a lasting problem is repeated every 6 hours, not every run; and at once when it comes back', async () => {
  const c = chain({ gas: USDC1 / 2n });
  let r = await go(c);
  assert.deepEqual(r.phone, ['Matchup: runner gas is low']);
  r = await go(c, { state: r.state, nowMs: NOW * 1000 + 600_000 });
  assert.deepEqual(r.phone, []);
  assert.equal((await go(c, { state: r.state, nowMs: NOW * 1000 + w.REPEAT_MS + 1 })).phone.length, 1);
  c.gas = 3n * USDC1;
  r = await go(c, { state: r.state, nowMs: NOW * 1000 + 700_000 });
  c.gas = USDC1 / 2n;
  assert.equal((await go(c, { state: r.state, nowMs: NOW * 1000 + 800_000 })).phone.length, 1);
});

test('a pushed price: alert only when far from BOTH Chainlink and the second exchange', async () => {
  const coinbase = (low, high) => async (url) => { assert.match(url, /^https:\/\/api\.exchange\.coinbase\.com\/products\/BTC-USD/); return [[NOW - 120, low, high, low, high, 1]]; };
  assert.deepEqual((await go(chain({ logs: [pushed(100_100, 100_000)] }))).phone, []); // near Chainlink: nothing asked
  assert.deepEqual((await go(chain({ logs: [pushed(100_800, 100_000)] }), { getJson: coinbase(100_700, 100_900) })).phone, []); // Chainlink was behind
  const bad = await go(chain({ logs: [pushed(100_800, 100_000)] }), { getJson: coinbase(99_950, 100_050) });
  assert.deepEqual(bad.phone, ['Matchup: a pushed price looks WRONG']);
  assert.match(bad.sent[0].message, /0\.80% from Chainlink .* outside the prices on Coinbase/);
  const alone = await go(chain({ logs: [pushed(100_800, 100_000)] }));
  assert.match(alone.sent[0].message, /no second exchange answered/);
  for (const [coin, bps] of Object.entries(w.FAR_BPS)) assert.ok(bps < { btc: 100, eth: 150, sol: 150, ethbtc: 250, solhype: 250 }[coin], `${coin}: a limit at or above the relay's band would never fire`);
});

test('coin vs coin: both coins are asked, and exchanges are tried one after another', async () => {
  const at = NOW - 60, asked = [];
  const getJson = async (url) => {
    asked.push(new URL(url).host);
    if (url.includes('coinbase')) throw new Error('down');
    if (url.includes('SOLUSD')) return { error: [], result: { SOLUSD: [[at - 60, '58', '60', '58', '59', '59', '1', 1]], last: 1 } };
    return { error: [], result: { HYPEUSD: [[at - 60, '29', '30', '29', '30', '29', '1', 1]], last: 1 } };
  };
  assert.deepEqual(await w.relayRange('solhype', at, getJson), { low: 58 / 30, high: 60 / 29, exchange: 'Kraken' });
  assert.deepEqual(asked, ['api.exchange.coinbase.com', 'api.kraken.com', 'api.exchange.coinbase.com', 'api.kraken.com']);
});

test('the runner is quiet: only for a round with calls on both sides', async () => {
  const m = P.markets[0]; // BTC 5m
  const k = Math.floor((NOW - m.offset) / m.round) - 3; // ended 10 to 15 minutes ago
  const lock = m.offset + k * m.round, id = `${m.id}:${k}`;
  assert.deepEqual((await go(chain({ rounds: { [id]: [5n, 0n] } }))).phone, []);
  const quiet = await go(chain({ rounds: { [id]: [5n, 5n] } }));
  assert.deepEqual(quiet.phone, ['Matchup: the runner is QUIET']);
  const priced = { logs: [pushed(1, 1, lock + 70)] };
  assert.deepEqual((await go(chain({ rounds: { [id]: [5n, 5n, 1] }, ...priced }))).phone, []); // priced and settled
  assert.deepEqual((await go(chain({ rounds: { [id]: [5n, 5n, 0] }, ...priced }))).phone, ['Matchup: a round is not settled']);
  // many quiet rounds at once: one alert, then at most one an hour
  const many = chain({ rounds: { [id]: [5n, 5n], [`${m.id}:${k - 1}`]: [5n, 5n], [`${m.id}:${k - 2}`]: [5n, 5n] } });
  const first = await go(many);
  assert.equal(first.phone.length, 1);
  assert.equal((await go(many, { state: first.state, nowMs: NOW * 1000 + 600_000 })).phone.length, 0);
});

test('a round that only just locked is not called quiet', () => {
  const r = { market: P.markets[0], round: 1, lock: 1000, end: 1300, up: 1n, down: 1n, state: 0 };
  assert.equal(w.quietAlert(r, [], 1170), null);
  assert.ok(w.quietAlert(r, [], 1181));
  const hour = { market: P.markets.find((m) => m.round === 3600), round: 1, lock: 1000, end: 4600, up: 1n, down: 1n, state: 0 };
  assert.equal(w.quietAlert(hour, [], 1000 + 900), null); // the runner may still try until 25% of the round
});

test('an alert the phone did not get is tried again, and its events are read again', async () => {
  const c = chain({ logs: [log('OwnershipTransferStarted', { previousOwner: P.owner, newOwner: EVIL })] });
  const r = await go(c, { ok: false });
  assert.equal(r.unsent.length, 1);
  assert.equal(r.state.nextBlock, null);
  assert.equal((await go(c, { state: r.state })).phone.length, 1);
});

test('the chain cannot be read: a failed run at once, a phone alert when it lasts, silence is never "all good"', async () => {
  const c = chain({ fail: true });
  const a = await go(c);
  assert.equal(a.blind, true);
  assert.deepEqual(a.phone, []);
  const b = await go(c, { state: a.state, nowMs: NOW * 1000 + 20 * 60_000 });
  assert.deepEqual(b.phone, ['Matchup: the watchdog cannot read Arc']);
});

test('after a gap it reads everything it missed; after a very long one it says what it skipped', async () => {
  const c = chain();
  await go(c, { state: { ...w.emptyState(), nextBlock: '900000' } });
  assert.equal(c.asked[0][0], 900_000n);
  assert.equal(c.asked.at(-1)[1], c.latest);
  c.latest = 2_000_000n;
  assert.deepEqual((await go(c, { state: { ...w.emptyState(), nextBlock: '900000' } })).phone, ['Matchup: the watchdog missed some time']);
});

test('ntfy: tries again, never logs the topic', async () => {
  const lines = [];
  let n = 0;
  const send = w.ntfySender({ topic: 'very-secret-topic', wait: async () => {}, log: (l) => lines.push(l), fetchFn: async (url) => { assert.match(url, /^https:\/\/ntfy\.sh\/very-secret-topic$/); return new Response('', { status: ++n < 3 ? 429 : 200 }); } });
  assert.equal(await send({ title: 'a', message: 'b' }), true);
  assert.equal(n, 3);
  assert.doesNotMatch(lines.join('\n'), /secret/);
});

test('the watchdog holds no key and cannot send a transaction; its workflow is read-only', () => {
  const code = fs.readFileSync(path.join(ROOT, 'scripts', 'watchdog.mjs'), 'utf8');
  assert.doesNotMatch(code, /PRIVATE_KEY|privateKeyToAccount|createWalletClient|writeContract|loadEnv/);
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'watchdog.yml'), 'utf8');
  assert.match(yml, /WATCHDOG_NTFY_TOPIC: \$\{\{ secrets\.WATCHDOG_NTFY_TOPIC \}\}/);
  assert.doesNotMatch(yml, /PRIVATE_KEY|pull_request/);
});

test('every GitHub workflow is read-only and every action is pinned to a full commit', () => {
  const dir = path.join(ROOT, '.github');
  const files = [...fs.readdirSync(path.join(dir, 'workflows')).map((f) => path.join(dir, 'workflows', f)), path.join(dir, 'actions', 'setup', 'action.yml')];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    if (f.includes('workflows')) {
      assert.match(text, /^permissions:\r?\n {2}contents: read\r?$/m, f);
      assert.doesNotMatch(text, /: write\b/, f);
    }
    for (const [, use] of text.matchAll(/uses:\s*(\S+)/g)) if (!use.startsWith('./')) assert.match(use, /@[0-9a-f]{40}$/, `${path.basename(f)}: ${use}`);
  }
});
