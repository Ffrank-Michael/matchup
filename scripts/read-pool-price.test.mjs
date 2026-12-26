// The sums of scripts/read-pool-price.mjs, without a network.  Run:  node --test scripts/read-pool-price.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { average, lastBlockAt, minutesUntil, priceOf, show } from './read-pool-price.mjs';

const Q96 = 2n ** 96n;
const ONE = 10n ** 30n;

test('the price is USDC for one token, whichever side the token is on and however many decimals USDC has', () => {
  assert.equal(priceOf(Q96, true, 18, 18), ONE);
  assert.equal(priceOf(Q96 * 2n, true, 18, 18), 4n * ONE);
  assert.equal(priceOf(Q96 * 2n, false, 18, 18), ONE / 4n);
  const near = priceOf(Q96 / 10n ** 6n, true, 18, 6); // token first, USDC with 6 decimals; the pool itself cuts this root
  assert.ok(near <= ONE && ONE - near < ONE / 10n ** 15n, String(near));
  assert.equal(priceOf(Q96 * 10n ** 6n, false, 18, 6), ONE); // USDC first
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
