// The sums of scripts/read-pool-price.mjs, without a network.  Run:  node --test scripts/read-pool-price.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { average, barred, buyIsFair, lastBlockAt, minutesUntil, priceOf, sellIsFair, show, tokensFor } from './read-pool-price.mjs';

const Q96 = 2n ** 96n;
const ONE = 10n ** 30n;
const TRADE_USD = 10_000n;

test('the price is USDC for one token, whichever side the token is on and however many decimals USDC has', () => {
  assert.equal(priceOf(Q96, true, 18, 18), ONE);
  assert.equal(priceOf(Q96 * 2n, true, 18, 18), 4n * ONE);
  assert.equal(priceOf(Q96 * 2n, false, 18, 18), ONE / 4n);
  const near = priceOf(Q96 / 10n ** 6n, true, 18, 6); // token first, USDC with 6 decimals; the pool itself cuts this root
  assert.ok(near <= ONE && ONE - near < ONE / 10n ** 15n, String(near));
  assert.equal(priceOf(Q96 * 10n ** 6n, false, 18, 6), ONE); // USDC first
});

test('a pool with a hook or a fee above 1% never counts', () => {
  const none = '0x0000000000000000000000000000000000000000';
  assert.equal(barred({ hooks: none, fee: 10_000 }), null);
  assert.match(barred({ hooks: none, fee: 10_001 }), /fee/);
  assert.match(barred({ hooks: '0x173c4Bdd5CF95A935D2B5636C573C5F4DF062044', fee: 100 }), /hook/);
});

test('$10,000 bought and sold: exactly 5% away is still fair, a little more is not, and a pool that runs dry fails', () => {
  const price = 2n * ONE; // $2, so $10,000 is 5,000 tokens
  assert.equal(tokensFor(price, 18), 5_000n * 10n ** 18n);
  const least = (TRADE_USD * ONE * 10n ** 18n * 100n + price * 105n - 1n) / (price * 105n); // the fewest tokens that are still fair
  assert.equal(buyIsFair(price, least, 18), true);
  assert.equal(buyIsFair(price, least - 1n, 18), false);
  assert.equal(buyIsFair(price, 0n, 18), false);
  assert.equal(sellIsFair(9_500n * 10n ** 6n, 6), true);
  assert.equal(sellIsFair(9_500n * 10n ** 6n - 1n, 6), false);
  assert.equal(sellIsFair(9_500n * 10n ** 18n, 18), true);
  assert.equal(sellIsFair(0n, 6), false);
});

test('61 readings, both ends included, and the average is cut and never rounded up', () => {
  const m = minutesUntil(Date.parse('2027-01-21T21:00Z') / 1000);
  assert.deepEqual([m.length, new Date(m[0] * 1000).toISOString(), new Date(m[60] * 1000).toISOString()], [61, '2027-01-21T20:00:00.000Z', '2027-01-21T21:00:00.000Z']);
  assert.equal(average([ONE, 3n * ONE]), 2n * ONE);
  assert.equal(average([ONE, ONE - 1n]) >= ONE, false);
  assert.equal(show(ONE - 1n), '0.99999999');
  assert.equal(show(1_050_000n * 10n ** 24n), '1.05000000');
});

test('the last block at or before a time, also when blocks share a second or are missing for a while', async () => {
  for (const time of [(n) => Math.floor(n / 2), (n) => n * 3, (n) => (n < 500 ? n : n + 90), (n) => Math.floor(n ** 1.5)]) {
    for (let t = time(1); t < time(999); t += 7) {
      const got = Number(await lastBlockAt(t, 1n, 1_000n, async (n) => time(Number(n))));
      assert.ok(time(got) <= t && time(got + 1) > t, `${t}: ${got}`);
    }
  }
  await assert.rejects(lastBlockAt(5, 10n, 20n, async (n) => Number(n)), /outside/);
});
