// node --test scripts/verify-source.test.mjs
// The contracts scripts/verify-source.mjs publishes: on the testnet the arena, the three relays, the three stand-ins and, when the
// file has them, each coin vs coin pair's RatioGuard and GuardedRelayFeed; mainnet's list is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyTargets } from './verify-source.mjs';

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
    { name: 'RatioGuard (ETH/BTC)', address: A(8) },
    { name: 'RatioGuard (SOL/BTC)', address: A(9) },
    { name: 'GuardedRelayFeed (ETH/BTC)', address: A(10) },
    { name: 'GuardedRelayFeed (SOL/BTC)', address: A(11) },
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
