import test from 'node:test';
import assert from 'node:assert/strict';
import { IDEA_MARKETS, LOSS_LIMIT, MAX_STAKE, cancelMarket, problemsWith, shortFeedMarket, shortResolverMarket, toTerms } from './event-markets.mjs';
import { CHAIN_ID, createRun, freshState } from './deploy-events-testnet.mjs';

const NOW = Date.parse('2026-12-23T12:00:00Z') / 1000;
const feeds = { BTC: '0x00000000000000000000000000000000000000B1', ETH: '0x00000000000000000000000000000000000000E1' };
const all = [...IDEA_MARKETS.map((m) => ({ ...m, startYesBps: 5000 })), cancelMarket(NOW), shortFeedMarket(NOW, 4_700_000_000_000n), shortResolverMarket(NOW)];

test('every market is within the contract limits', () => {
  assert.deepEqual(all.flatMap((m) => problemsWith(m, NOW)), []);
  assert.deepEqual(IDEA_MARKETS.map((m) => m.idea), [1, 2, 5, 9, 20]);
});

test('bad settings are found', () => {
  const m = { ...IDEA_MARKETS[2], startYesBps: 5000 };
  for (const bad of [{ startYesBps: 499 }, { rules: '' }, { rules: 'x'.repeat(1001) }, { source: '' }, { lockTime: m.resultTime - 3599 }, { deadline: m.resultTime + 31 * 86_400 }]) {
    assert.equal(problemsWith({ ...m, ...bad }, NOW).length, 1, JSON.stringify(bad));
  }
  assert.equal(problemsWith(m, m.lockTime).length, 1);
});

test('type A markets say TEST PRICES in the question and the rules', () => {
  for (const m of all.filter((x) => x.type === 'A')) {
    assert.match(m.question, /\[TEST PRICES\]/);
    assert.match(m.rules, /^TEST PRICES, not a real Chainlink feed/);
  }
});

test('calls stop before the polls open, and before the CPI release', () => {
  const by = Object.fromEntries(IDEA_MARKETS.map((m) => [m.key, m]));
  assert.ok(by['nigeria-tinubu'].lockTime < Date.parse('2027-01-16T00:00:00+01:00') / 1000);
  assert.ok(by['us-cpi-3-3'].lockTime <= Date.parse('2027-01-12T13:30:00Z') / 1000);
});

test('terms: 5 USDC loss limit, 2 USDC per wallet, and only the fields of their own type', () => {
  for (const m of all) {
    const t = toTerms(m, { feeds, resolver: '0x0000000000000000000000000000000000000001' });
    assert.equal(t.lossLimit, LOSS_LIMIT);
    assert.equal(t.maxStake, MAX_STAKE);
    assert.equal(LOSS_LIMIT, 5_000_000n);
    assert.equal(MAX_STAKE, 2_000_000n);
    assert.equal(t.settlement === 0, t.strike > 0n);
    assert.equal(t.settlement === 1, t.challengeBond > 0n);
  }
});

test('any chain but Arc testnet is refused, before anything is sent', async () => {
  const pub = new Proxy({ getChainId: async () => 5042 }, { get: (o, k) => o[k] ?? (() => { throw new Error(`used ${String(k)}`); }) });
  const run = createRun({ pub, chain: { id: CHAIN_ID }, accounts: {}, stateFile: 'does-not-exist.json', built: {}, initial: freshState({}) });
  await assert.rejects(run.send(), /REFUSED/);
  await assert.rejects(run.dryRun(), /REFUSED/);
});
