// node --test scripts/verify-source.test.mjs
// The contracts scripts/verify-source.mjs publishes: on the testnet the arena, the three relays, the three stand-ins and, when the
// file has them, each coin vs coin pair's RatioGuard and GuardedRelayFeed; mainnet's list is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { compile } from './compile.mjs';
import { TESTNET_SOURCE, verifyTargets } from './verify-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = (n) => `0x${String(n).padStart(40, '0')}`;
const base = {
  arena: { address: A(1) },
  feeds: { btc: { address: A(2) }, eth: { address: A(3) }, sol: { address: A(4) } },
  guards: { btc: { address: A(5) }, eth: { address: A(6) }, sol: { address: A(7) } },
};
const ratio = {
  guards: { ethbtc: { address: A(8) }, solbtc: { address: A(9) } },
  feeds: { ethbtc: { address: A(10) }, solbtc: { address: A(11) } },
};

test('testnet with coin vs coin: adds each RatioGuard and its GuardedRelayFeed', () => {
  const t = verifyTargets({ ...base, ratio }, false);
  assert.equal(t.length, 11);
  assert.deepEqual(t.slice(7), [
    { name: 'RatioGuard (ETH/BTC)', address: A(8), commit: '08dc7f4' },
    { name: 'RatioGuard (SOL/BTC)', address: A(9), commit: '08dc7f4' },
    { name: 'GuardedRelayFeed (ETH/BTC)', address: A(10), commit: null },
    { name: 'GuardedRelayFeed (SOL/BTC)', address: A(11), commit: null },
  ]);
});

test('testnet without st.ratio: the arena, three relays and three stand-ins only', () => {
  const t = verifyTargets(base, false);
  assert.equal(t.length, 7);
  assert.ok(!t.some((x) => /RatioGuard|\/BTC\)/.test(x.name)));
});

test('mainnet keeps its list: the arena and the three relays, no stand-ins, no coin vs coin', () => {
  const t = verifyTargets({ ...base, ratio }, true);
  assert.deepEqual(t.map((x) => x.name), ['PredictionArena', 'GuardedRelayFeed (BTC/USD)', 'GuardedRelayFeed (ETH/USD)', 'GuardedRelayFeed (SOL/USD)']);
});

test('the real testnet file lists the four coin vs coin contracts', () => {
  const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'arc-testnet.json'), 'utf8'));
  const names = verifyTargets(st, false).map((x) => x.name);
  for (const n of ['RatioGuard (ETH/BTC)', 'RatioGuard (SOL/BTC)', 'GuardedRelayFeed (ETH/BTC)', 'GuardedRelayFeed (SOL/BTC)']) assert.ok(names.includes(n), n);
});

test('testnet: the arena and the USD relays use f92512b, the RatioGuards 08dc7f4, the rest the current source', () => {
  assert.deepEqual(TESTNET_SOURCE, { arena: 'f92512b', usdRelay: 'f92512b', ratioGuard: '08dc7f4' });
  const byName = Object.fromEntries(verifyTargets({ ...base, ratio }, false).map((t) => [t.name, t.commit]));
  assert.deepEqual(byName, {
    PredictionArena: 'f92512b',
    'GuardedRelayFeed (BTC/USD)': 'f92512b',
    'GuardedRelayFeed (ETH/USD)': 'f92512b',
    'GuardedRelayFeed (SOL/USD)': 'f92512b',
    'MockPriceFeed, Chainlink stand-in (BTC/USD)': null,
    'MockPriceFeed, Chainlink stand-in (ETH/USD)': null,
    'MockPriceFeed, Chainlink stand-in (SOL/USD)': null,
    'RatioGuard (ETH/BTC)': '08dc7f4',
    'RatioGuard (SOL/BTC)': '08dc7f4',
    'GuardedRelayFeed (ETH/BTC)': null,
    'GuardedRelayFeed (SOL/BTC)': null,
  });
});

test('mainnet: no old commits, every contract on the current source', () => {
  for (const t of verifyTargets({ ...base, ratio }, true)) assert.equal(t.commit, null, t.name);
});

test('compile(commit) reads the source of that commit; compile() still reads the disk', () => {
  const now = compile();
  const old = compile('f92512b');
  assert.notEqual(old.arena.deployedBytecode, now.arena.deployedBytecode); // the arena was rewritten after f92512b
  assert.equal(old.ratioGuard, null); // RatioGuard did not exist yet
  assert.deepEqual(Object.keys(old.standardInput.sources).filter((f) => f.startsWith('contracts/')).sort(), [
    'contracts/GuardedRelayFeed.sol', 'contracts/PredictionArena.sol', 'contracts/interfaces/AggregatorV3Interface.sol', 'contracts/mocks/MockPriceFeed.sol',
  ]);
  assert.match(old.standardInput.sources['contracts/GuardedRelayFeed.sol'].content, /Kairo relay /);
  assert.ok(compile('08dc7f4').ratioGuard);
  assert.match(now.standardInput.sources['contracts/GuardedRelayFeed.sol'].content, /Matchup relay /);
  assert.ok(now.ratioGuard);
});
