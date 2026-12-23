// node --test runner/marketDesk.test.mjs   (no network, no keys, no chain)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { LOSS_LIMIT } from '../scripts/event-markets.mjs';
import { CALENDAR } from './deskCalendar.mjs';
import * as C from './deskChecks.mjs';
import { readCoin, readOdds, readResult, yearlyChange } from './deskSources.mjs';
import { CHAIN_ID, DESK_ALERTS, ROLES, Stop, decide, loadWallets, openState, pass, readArgs } from './marketDesk.mjs';

const at = (iso) => Math.floor(Date.parse(iso) / 1000);
const DAY = 86_400, HOUR = 3600;
const NOW = at('2026-12-23T12:00:00Z');
const FEED = Object.fromEntries(['BTC', 'ETH', 'SOL'].map((c, i) => [c, `0x${String(i + 1).repeat(40)}`]));
const addr = (n) => `0x${n.repeat(40)}`;
const RICH = LOSS_LIMIT * 20n;

const terms = (o = {}) => ({
  question: 'Will it rain?', rules: 'YES if so.', source: 'https://x.y', topic: 3, settlement: 1, startYesBps: 5000, lockTime: NOW + 5 * DAY, resultTime: NOW + 6 * DAY,
  deadline: NOW + 9 * DAY, lossLimit: LOSS_LIMIT, maxStake: 2_000_000n, feed: addr('0'), strike: 0n, maxPriceAge: 0, resolver: addr('b'), challengeBond: 1_000_000n, ...o,
});
const chainState = (o = {}) => ({ status: 0, proposedAt: 0, challengedAt: 0, ...o });
const onChain = (o, status = 0, st = {}, id = 9) => C.toMarket(id, [terms(o), chainState({ status, ...st })], status, addr('c'));
const idea = (key) => ({ ...CALENDAR.find((d) => d.key === key), type: 'B', startYesBps: 5000 });
const refuse = (m, o = {}) => C.refusals(m, { now: NOW, markets: [], free: RICH, ...o });

// ---------------------------------------------------------------- the calendar

test('every idea is complete, dated from an official page, and only the any-day one is refused', () => {
  assert.equal(new Set(CALENDAR.map((d) => d.key)).size, CALENDAR.length);
  for (const d of CALENDAR) {
    const no = C.refusals({ ...d, type: 'B', startYesBps: 5000 }, { now: Math.max(NOW, d.from ?? 0), markets: [], free: RICH });
    assert.deepEqual(no, d.anyDay ? ['the answer could become clear on any day before calls stop'] : [], d.key);
    if (d.dates) assert.ok(C.OFFICIAL.some((o) => new URL(d.dates).hostname.endsWith(o)), d.key);
    else assert.match(d.key, /^ai-/); // a leaderboard has no release date
    assert.doesNotMatch(d.question + d.rules, /\u2014|\bbet(s|ting)?\b/i, d.key);
    assert.ok(d.lockTime <= at('2027-02-22T00:00:00Z'), d.key);
  }
});

test('no two ideas decide on the same thing', () => {
  for (const a of CALENDAR) for (const b of CALENDAR) if (a !== b) assert.ok(!C.isDuplicate({ ...a, type: 'B' }, { ...b, byFeed: false }), `${a.key} / ${b.key}`);
});

// ---------------------------------------------------------------- refusals

test('refuses a market whose result could be known before calls stop', () => {
  const m = idea('us-gdp-q4');
  assert.match(refuse({ ...m, known: m.lockTime + HOUR - 1 })[0], /could be known/);
  assert.match(refuse({ ...m, known: undefined })[0], /could be known/);
  assert.deepEqual(refuse({ ...m, known: m.lockTime + HOUR }), []);
});

test('refuses an unclear source or unclear rules', () => {
  const m = idea('us-gdp-q4');
  for (const source of ['http://www.bea.gov/x', 'https://bea.gov.evil.com/', 'https://evilbea.gov/', 'https://x.com/BEA', 'BEA', '', 'https://bea.gov@evil.com/']) {
    assert.ok(refuse({ ...m, source }).some((r) => /source/.test(r)), source);
  }
  assert.ok(refuse({ ...m, rules: 'YES if it is low, else NO.' }).some((r) => /without a result/.test(r)));
  assert.ok(refuse({ ...m, rules: 'We will decide. If not, there is no result and everyone gets their stake back.' }).some((r) => /exactly what is YES/.test(r)));
});

test('refuses a duplicate of an open market, but not of a finished one', () => {
  const m = idea('us-cpi-jan');
  const twin = { question: 'Will US yearly inflation (CPI) for January 2027 be exactly 3.1%?', source: m.source, lockTime: m.lockTime, resultTime: m.resultTime, deadline: m.deadline };
  assert.match(refuse(m, { markets: [onChain(twin)] }).join(), /duplicates open market 9/);
  assert.deepEqual(refuse(m, { markets: [onChain(twin, 5)] }), []);
  const btc = C.weeklyMarket('BTC', FEED.BTC, 86_640, at('2027-01-05T17:00:00Z'), NOW);
  const same = { settlement: 0, feed: FEED.BTC, resultTime: btc.resultTime, lockTime: btc.lockTime, question: 'Another target?' };
  assert.match(refuse(btc, { markets: [onChain(same)] }).join(), /duplicates/);
  assert.deepEqual(refuse(btc, { markets: [onChain({ ...same, resultTime: btc.resultTime - 7 * DAY, lockTime: btc.lockTime - 7 * DAY })] }), []);
});

test('refuses when the vault cannot pay its full loss limit', () => {
  assert.match(refuse(idea('us-gdp-q4'), { free: LOSS_LIMIT - 1n }).join(), /less than the full loss limit/);
  assert.deepEqual(refuse(idea('us-gdp-q4'), { free: LOSS_LIMIT }), []);
});

// ---------------------------------------------------------------- weekly price markets

test('weekly markets: next one opens before the current one stops, and never twice', () => {
  const first = onChain({ settlement: 0, feed: FEED.BTC, question: '[TEST PRICES] Will Bitcoin be up?', lockTime: at('2026-12-28T17:00:00Z'), resultTime: at('2026-12-29T17:00:00Z') });
  assert.equal(C.nextWeekly(FEED.BTC, [first], NOW), null);
  const early = at('2026-12-26T17:00:00Z');
  assert.ok(early < first.lockTime);
  const end = C.nextWeekly(FEED.BTC, [first], early);
  assert.equal(end, at('2027-01-05T17:00:00Z'));
  const next = { ...first, lockTime: end - DAY, resultTime: end };
  assert.equal(C.nextWeekly(FEED.BTC, [first, next], early), null);
  assert.equal(C.nextWeekly(FEED.SOL, [first, next], NOW), at('2026-12-29T17:00:00Z')); // a coin without any market starts at once
  assert.equal(C.nextWeekly(FEED.BTC, [first, next], at('2027-02-01T09:00:00Z')), at('2027-02-09T17:00:00Z')); // after a long stop: at least a day to call
});

test('weekly markets: target near the price, fair odds, valid terms', () => {
  const end = at('2027-01-05T17:00:00Z');
  for (const [coin, price] of [['BTC', 86_640], ['ETH', 2_913.4], ['SOL', 121.7]]) {
    const m = C.weeklyMarket(coin, FEED[coin], price, end, NOW);
    assert.ok(Math.abs(Number(m.strike) / 1e8 - price) / price < 0.01, coin);
    assert.ok(m.startYesBps >= 4000 && m.startYesBps <= 6000, `${coin} ${m.startYesBps}`);
    assert.deepEqual(refuse(m), []);
    assert.match(m.question, /^\[TEST PRICES\] .* on 5 January 2027 at 17:00 UTC\?$/);
  }
  assert.equal(C.weeklyOdds(200, 100, 7 * DAY, 0.5), 8000);
  assert.equal(C.weeklyOdds(100, 200, 7 * DAY, 0.5), 2000);
  assert.equal(C.weeklyOdds(100, 100, 7 * DAY, 0.5), 5000);
});

// ---------------------------------------------------------------- results

const answers = (map) => async (url) => { const k = Object.keys(map).find((x) => url.includes(x)); return { ok: k !== undefined, status: 404, text: async () => map[k] }; };
const bls = (rows) => JSON.stringify({ Results: { series: [{ data: rows.map(([year, period, value]) => ({ year, period, value })) }] } });
const quick = (map) => ({ fetchFn: answers(map), tries: 1 });
const CPI = { question: 'Will US yearly inflation (CPI) for December 2026 be exactly 3.3%?', source: 'https://www.bls.gov/news.release/cpi.htm', resultTime: NOW };

test('a result is posted only when two sources agree', async () => {
  const good = { CUUR0000SA0: bls([['2026', 'M12', '334.750'], ['2025', 'M12', '324.054']]), 'CPIAUCNS&cosd=2026': 'd,v\n2026-12-01,334.750\n', 'CPIAUCNS&cosd=2025': 'd,v\n2025-12-01,324.054\n' };
  assert.deepEqual(await readResult(CPI, NOW + 60, quick(good)), { ok: true, yes: true, detail: 'BLS: 3.3, FRED: 3.3' });
  const other = await readResult(CPI, NOW + 60, quick({ ...good, 'CPIAUCNS&cosd=2026': 'd,v\n2026-12-01,335.100\n' }));
  assert.equal(other.ok, false);
  assert.match(other.detail, /disagree/);
  const missing = await readResult(CPI, NOW + 60, quick({ ...good, CUUR0000SA0: bls([['2026', 'M11', '334.0']]) }));
  assert.deepEqual([missing.ok, missing.wait], [false, true]);
  assert.equal((await readResult(CPI, NOW + 60, quick({}))).ok, false); // a site that is down
  assert.equal((await readResult(CPI, NOW, quick(good))).ok, false); // not before the result time
  assert.equal((await readResult(CPI, NOW + 4 * DAY, quick(good))).ok, false); // a corrected number could be online
  assert.equal((await readResult({ ...CPI, source: 'https://other.example' }, NOW + 60, quick(good))).ok, false);
});

test('questions without a reader are never answered by the desk', async () => {
  for (const d of CALENDAR.filter((x) => !['us-jobs-dec', 'us-jobs-jan', 'us-cpi-jan', 'fed-jan'].includes(x.key))) {
    const r = await readResult(d, d.resultTime + 60, { fetchFn: async () => { throw new Error('must not be asked'); }, tries: 1 });
    assert.deepEqual([r.ok, r.wait], [false, false], d.key);
  }
});

test('jobs and Fed questions from the calendar are read right', async () => {
  const jobs = CALENDAR.find((d) => d.key === 'us-jobs-jan');
  const j = (v) => quick({ LNS14000000: bls([['2027', 'M01', v]]), UNRATE: `d,v\n2027-01-01,${v}\n` });
  assert.equal((await readResult(jobs, jobs.resultTime + 60, j('4.1'))).yes, true);
  assert.equal((await readResult(jobs, jobs.resultTime + 60, j('4.0'))).yes, false);
  const fed = CALENDAR.find((d) => d.key === 'fed-jan');
  const f = (day, v) => quick({ newyorkfed: JSON.stringify({ refRates: [{ effectiveDate: day, targetRateTo: v }] }), DFEDTARU: `d,v\n${day},${v}\n` });
  assert.equal((await readResult(fed, fed.resultTime + 2 * DAY, f('2027-01-28', 4.5))).yes, true);
  assert.equal((await readResult(fed, fed.resultTime + 2 * DAY, f('2027-01-28', 4.25))).yes, false);
  assert.equal((await readResult(fed, fed.resultTime + 60, f('2027-01-27', 4.25))).ok, false); // the old range is not an answer
});

test('yearly change: rounded like the release, and no answer on a rounding edge', () => {
  assert.equal(yearlyChange('336.040', '324.122'), '3.7');
  assert.equal(yearlyChange('99.000', '100.000'), '-1.0');
  assert.equal(yearlyChange('103.250', '100.000'), null);
});

test('prices need a second exchange close by; odds need the exact question', async () => {
  const p = (a, b) => quick({ bitfinex: JSON.stringify([0, 0, 0, 0, 0, 0, a]), coinbase: JSON.stringify({ price: String(b) }) });
  assert.equal(await readCoin('SOL', p(120, 121)), 120);
  await assert.rejects(readCoin('SOL', p(120, 130)), /differs too much/);
  await assert.rejects(readCoin('SOL', quick({ bitfinex: JSON.stringify([0, 0, 0, 0, 0, 0, 120]) })), /no second exchange/);
  const o = quick({ gamma: JSON.stringify([{ markets: [{ question: 'Q?', active: true, closed: false, outcomePrices: '["0.374","0.626"]' }] }]) });
  assert.equal(await readOdds({ slug: 's', question: 'Q?' }, o), 3700);
  assert.equal(await readOdds({ slug: 's', question: 'Other?' }, o), null);
});

// ---------------------------------------------------------------- approval

const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-')), 'state.json');
const withDraft = (over = {}) => {
  const s = openState(temp());
  const d = { ...idea('us-gdp-q4'), ...over };
  const id = C.draftId(d);
  s.st.drafts[id] = { ...d, status: 'waiting' };
  return { s, id };
};

test('approve and skip work on one exact draft', () => {
  const { s, id } = withDraft();
  assert.throws(() => decide(s, 'ffffffff', true, null, NOW), Stop);
  assert.throws(() => decide(s, '__proto__', true, null, NOW), Stop);
  assert.throws(() => decide(s, id, true, 99, NOW), /5 to 95/);
  assert.match(decide(s, id, true, null, NOW), /Approved/);
  assert.equal(s.st.drafts[id].approvedBps, 5000);
  decide(s, id, false, null, NOW);
  assert.equal(s.st.drafts[id].status, 'skipped');
  const none = withDraft({ startYesBps: null });
  assert.throws(() => decide(none.s, none.id, true, null, NOW), /--odds/);
  decide(none.s, none.id, true, 55, NOW);
  assert.equal(none.s.st.drafts[none.id].approvedBps, 5500);
  assert.throws(() => decide(none.s, none.id, true, 55, idea('us-gdp-q4').lockTime), /too late/);
});

test('the phone message has everything, fits one alert, and says to approve on the computer', () => {
  for (const d of CALENDAR) {
    const id = C.draftId(d);
    const text = C.draftMessage({ ...d, id, startYesBps: null });
    for (const part of [d.question, d.rules, d.source, `--approve ${id}`, `--skip ${id}`, 'Calls stop', 'Result from']) assert.ok(text.includes(part), `${d.key}: ${part}`);
    assert.ok(Buffer.byteLength(text) < 4096);
  }
});

// ---------------------------------------------------------------- keys and options

test('the desk refuses any wallet file with more than its three roles', () => {
  const file = temp();
  const w = (roles) => fs.writeFileSync(file, JSON.stringify(Object.fromEntries(roles.map((r) => [r, { key: generatePrivateKey() }]))));
  w(ROLES);
  assert.deepEqual(Object.keys(loadWallets(file)), ROLES);
  w([...ROLES, 'owner']);
  assert.throws(() => loadWallets(file), /must not have \(owner\)/);
  const src = fs.readFileSync(new URL('./marketDesk.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /events-testnet\.json'\), *'utf8'\)\)\.(owner|resolver)|wallets', 'events|withdrawVault|ruleOnChallenge|cancelMarket|MAINNET/);
});

test('options: dry run by default, no mainnet', () => {
  assert.equal(readArgs([]).send, false);
  for (const bad of [['--mainnet'], ['--at', '2026-12-27T09:00Z', '--send'], ['--watch'], ['--at', 'soon'], ['--odds', '50'], ['--approve']]) assert.throws(() => readArgs(bad), Stop, bad.join(' '));
});

// ---------------------------------------------------------------- a whole pass on a pretend chain

function world({ markets = [], free = RICH, chainId = CHAIN_ID, owner = addr('a'), role = true, accounts, feeds = FEED, state, send = false, odds = 4000, prices = 100, result = { ok: false, wait: false, detail: 'by hand' }, now = NOW } = {}) {
  const sent = [], alerts = [], lines = [];
  const list = [...markets];
  const answer = ({ functionName: f, args = [] }) => {
    if (f === 'marketCount') return BigInt(list.length);
    if (f === 'getMarket') return [list[Number(args[0])].terms, list[Number(args[0])].state];
    if (f === 'currentStatus') return list[Number(args[0])].status;
    if (f === 'vaultFree') return free;
    if (f === 'owner') return owner;
    if (!role && f.startsWith('creator')) throw new Error('execution reverted');
    return { creator: accounts?.creator.address ?? addr('d'), creatorResolver: accounts?.resolver.address ?? addr('b'), creatorLimits: [12, 5, LOSS_LIMIT, 2_000_000n], creatorOpen: 0n, creatorMadeOn: 0n, creatorFeeds: true,
      latestRoundData: [7n, 100n * 10n ** 8n, 0n, BigInt(now), 7n] }[f];
  };
  const pub = {
    getChainId: async () => chainId, getBlock: async () => ({ timestamp: BigInt(now) }), readContract: async (c) => answer(c), multicall: async ({ contracts }) => contracts.map(answer),
    getTransactionCount: async () => 0, simulateContract: async ({ functionName, args, account }) => ({ request: { functionName, args, from: account.address } }),
    waitForTransactionReceipt: async () => ({ status: 'success' }),
  };
  const wallet = { writeContract: async (r) => { sent.push(r); if (r.functionName === 'createMarket') list.push({ terms: r.args[0], state: chainState(), status: 0 }); return '0x1'; } };
  const st = state ?? openState(temp());
  const run = () => pass({ pub, wallet, contract: addr('c'), feeds, state: st, send, daily: true, accounts, log: (l) => lines.push(l), alert: async (type, key, message) => { alerts.push({ type, key, message }); },
    sources: { readCoin: async () => prices, readOdds: async (o) => (o ? odds : null), readResult: async () => result } });
  return { run, sent, alerts, lines, st, list };
}
const row = (o, status = 0, st = {}) => ({ terms: terms(o), state: chainState({ status, ...st }), status });
const keys = () => Object.fromEntries(ROLES.map((r) => [r, privateKeyToAccount(generatePrivateKey())]));

test('refuses any other chain, the owner key, and a contract without the role', async () => {
  await assert.rejects(world({ chainId: 5042 }).run(), /REFUSED: this is chain 5042/);
  const accounts = keys();
  for (const r of ROLES) { const w = world({ accounts, send: true, owner: accounts[r].address }); await assert.rejects(w.run(), /owner key must never be here/); assert.equal(w.sent.length, 0); }
  await assert.rejects(world({ accounts, send: true, role: false }).run(), /no creator role/);
});

test('a dry run sends nothing and saves nothing', async () => {
  const w = world({});
  const did = await w.run();
  assert.equal(w.sent.length, 0);
  assert.deepEqual(w.st.st, { drafts: {}, lastPass: 0, lastDay: '' });
  assert.equal(did.created.length, 3);
  assert.ok(did.drafts.length > 0 && did.drafts.length <= C.DRAFTS_PER_DAY);
});

test('a real pass makes the three price markets, only suggests ideas, and repeats nothing', async () => {
  const w = world({ accounts: keys(), send: true });
  await w.run();
  assert.deepEqual(w.sent.map((s) => s.functionName), ['createMarket', 'createMarket', 'createMarket']);
  assert.ok(w.sent.every((s) => s.args[0].settlement === 0)); // price markets only: no idea was created
  const drafts = Object.values(w.st.st.drafts);
  assert.ok(drafts.length && drafts.every((d) => d.status === 'waiting'));
  await w.run();
  assert.equal(w.sent.length, 3);
});

test('an approved draft is created once; changed text or a big move in the odds stops it', async () => {
  const w = world({ accounts: keys(), send: true });
  await w.run();
  const [id, d] = Object.entries(w.st.st.drafts).find(([, x]) => x.odds);
  decide(w.st, id, true, null, NOW);
  await w.run();
  assert.equal(w.sent.at(-1).args[0].question, d.question);
  assert.equal(w.st.st.drafts[id].status, 'created');
  const n = w.sent.length;
  await w.run();
  assert.equal(w.sent.length, n);

  const [id2, d2] = Object.entries(w.st.st.drafts).find(([, x]) => x.status === 'waiting');
  decide(w.st, id2, true, 50, NOW);
  d2.rules += ' And more.';
  await w.run();
  assert.equal(w.sent.length, n);
  assert.match(w.alerts.at(-1).message + w.alerts.map((a) => a.message).join(), /text was changed/);

  const m = world({ accounts: keys(), send: true, odds: 9000 });
  const one = withDraft();
  decide(one.s, one.id, true, null, NOW);
  Object.assign(m.st.st.drafts, one.s.st.drafts);
  await m.run();
  assert.ok(!m.sent.some((s) => s.args[0].question === idea('us-gdp-q4').question));
  assert.equal(m.st.st.drafts[one.id].status, 'waiting');
});

test('results: two agreeing sources are posted by the resolver, anything else is an alert', async () => {
  const accounts = keys();
  const due = row({ ...CPI, source: CPI.source, lockTime: NOW - DAY, resultTime: NOW - HOUR, resolver: accounts.resolver.address });
  const yes = world({ accounts, send: true, markets: [due], result: { ok: true, yes: true, detail: 'both 3.3' } });
  await yes.run();
  const post = yes.sent.find((s) => s.functionName === 'postResult');
  assert.deepEqual([post.args, post.from], [[0n, true, CPI.source], accounts.resolver.address]);
  const no = world({ accounts, send: true, markets: [due] });
  await no.run();
  assert.ok(!no.sent.some((s) => s.functionName === 'postResult'));
  assert.ok(no.alerts.some((a) => a.type === 'due' && a.key === '0'));
});

test('alerts: few markets in a tab, low vault, a challenge, a late result, a missing price, a long gap', async () => {
  const st = openState(temp());
  st.st.lastPass = NOW - 5 * HOUR;
  const w = world({ state: st, free: LOSS_LIMIT, markets: [
    row({ question: 'Challenged?' }, 2, { challengedAt: NOW - HOUR }),
    row({ question: 'Late?', lockTime: NOW - 3 * DAY, resultTime: NOW - 2 * DAY }),
    row({ question: 'Price?', settlement: 0, feed: FEED.BTC, lockTime: NOW - 3 * DAY, resultTime: NOW - 2 * DAY }),
  ] });
  const read = w.run;
  await read();
  const has = (type, key) => w.alerts.some((a) => a.type === type && a.key === key);
  for (const [t, k] of [['tab', 'Local'], ['tab', 'Real World'], ['vault', 'vault'], ['challenge', '0'], ['missed', 'result 1'], ['missed', 'gap']]) assert.ok(has(t, k), `${t} ${k}`);
  for (const a of w.alerts) assert.ok(DESK_ALERTS[a.type], a.type);
});

test('duties: prices in the last 50 minutes, then settle; final markets are written down; rehearsals are left alone', () => {
  const feed = { settlement: 0, feed: FEED.BTC, lockTime: NOW - DAY, resultTime: NOW + C.PRICE_WINDOW };
  assert.deepEqual(C.duties([onChain(feed)], NOW - 1), []);
  assert.equal(C.duties([onChain(feed)], NOW)[0].do, 'price');
  assert.equal(C.duties([onChain(feed)], NOW + C.PRICE_WINDOW + 1)[0].do, 'settle');
  assert.equal(C.duties([{ ...onChain({}), status: 'yes', written: 'proposed' }], NOW)[0].do, 'finalize');
  assert.deepEqual(C.duties([onChain({ question: '[REHEARSAL] x?' }, 2)], NOW), []);
});

test('vault money is counted down while planning, so the last market is refused', async () => {
  const w = world({ free: LOSS_LIMIT * 2n });
  const did = await w.run();
  assert.equal(did.created.length, 2);
  assert.match(did.refused[0].no.join(), /full loss limit/);
});
