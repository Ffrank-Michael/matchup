import test from 'node:test';
import assert from 'node:assert/strict';
import { MIXES, bestStake, buy, liquidity, payout, priceMoves, rng, simulate, simulateMarket } from './simulate-vault.mjs';

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

test('same numbers as the contract (contracts/test/LmsrMath.t.sol, test_priceMovesOfTheSimulation)', () => {
  near(buy(liquidity(5, 0.5), 0.5, 1).shares, 1.878098);
  const moves = [5, 20].map((limit) => priceMoves(limit, 0.5).map((m) => Number((m.newPrice * 100).toFixed(1))));
  assert.deepEqual(moves, [[56.5, 75, 87.5], [51.7, 58, 64.6]]);
  assert.equal(priceMoves(5, 0.8)[2].refused, true);
});

test('fee is 2 % of the profit only', () => {
  near(payout(5, 10), 9.9);
  near(payout(5, 5), 5);
});

test('no market ever loses more than its limit, whoever plays', () => {
  for (const limit of [5, 20]) {
    for (const mix of [...MIXES, { sharp: 0, insider: 1 }]) {
      const r = rng(42);
      for (let i = 0; i < 2000; i++) assert.ok(simulateMarket(r, limit, mix).profit >= -limit);
    }
  }
});

test('a sharp player never pays more than the call is worth, and stops when it is not worth it', () => {
  const b = liquidity(20, 0.5);
  assert.equal(bestStake(b, 0.5, 0.5, 10), 0);
  const stake = bestStake(b, 0.5, 0.6, 10);
  const profit = (m) => 0.6 * payout(m, buy(b, 0.5, m).shares) - m;
  assert.ok(profit(stake) > 0);
  assert.ok(profit(stake) >= profit(stake * 0.9) && profit(stake) >= profit(stake * 1.1));
});

test('the same seed gives the same result', () => {
  const o = { seed: 3, markets: 50, limit: 5, mix: MIXES[1] };
  assert.deepEqual(simulate(o), simulate(o));
});
