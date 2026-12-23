// node --test scripts/emergency.test.mjs     (no network, no key)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getAddress } from 'viem';
import { parseArgs, phoneText, readStatus, sendAll, SEND_FLAG, stepsFor, tryAll } from './emergency.mjs';
import { ROOT } from './lib.mjs';

const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'arc-mainnet.json'), 'utf8'));
const OWNER = getAddress(record.owner), RUNNER = getAddress(record.pusher), ZERO = '0x0000000000000000000000000000000000000000';
const NEW = getAddress('0x00000000000000000000000000000000000000aa');

/** A made-up chain that really changes when something is sent, with the contracts' own rules. */
function chain() {
  const s = { count: 14, paused: new Set(), owner: {}, pending: {}, pusher: {}, sent: [] };
  const owner = (a) => s.owner[a] ?? OWNER;
  const check = ({ address, functionName, account }) => {
    const from = getAddress(account.address ?? account);
    if (functionName === 'acceptOwnership' ? from !== s.pending[address] : from !== owner(address)) throw new Error('OwnableUnauthorizedAccount');
  };
  s.pub = {
    readContract: async ({ address, functionName, args }) => ({
      owner: () => owner(address), pendingOwner: () => s.pending[address] ?? ZERO, pusher: () => s.pusher[address] ?? RUNNER,
      marketCount: () => BigInt(s.count), marketName: () => `market ${args[0]}`,
      markets: () => [record.markets[Number(args[0])]?.feed ?? NEW, ZERO, 300, 0, 1n, s.paused.has(Number(args[0]))],
    })[functionName](),
    simulateContract: async (c) => { check(c); return { request: c }; },
    waitForTransactionReceipt: async () => ({ status: 'success' }),
  };
  s.wallet = (address) => ({ account: { address }, writeContract: async (c) => {
    check(c);
    s.sent.push(c);
    const a = c.address, v = c.args[0];
    if (c.functionName === 'setMarketPaused') s.paused[c.args[1] ? 'add' : 'delete'](Number(v));
    if (c.functionName === 'setPusher') s.pusher[a] = v;
    if (c.functionName === 'transferOwnership') s.pending[a] = v;
    if (c.functionName === 'acceptOwnership') { s.owner[a] = s.pending[a]; s.pending[a] = ZERO; }
    return '0x1';
  } });
  return s;
}
const args = (...a) => { const r = parseArgs(a); assert.equal(r.error, null, r.error); return r; };

test('the command line: a dry run unless the long flag is there; typing mistakes stop it', () => {
  assert.equal(args('pause').send, false);
  assert.equal(args('pause', SEND_FLAG).send, true);
  assert.equal(args().action, 'status');
  assert.equal(args('owner', NEW, '--only', 'arena').only, 'arena');
  for (const bad of [['puase'], ['pusher'], ['pusher', '0x123'], ['pusher', ZERO], ['pause', 'BTC'], ['owner', NEW, NEW], ['pause', '--send'], ['owner', NEW, '--only'],
    ['owner', RUNNER.replace(/[a-f]/, (c) => c.toUpperCase()).replace(/[A-F](?=[^A-F]*$)/, (c) => c.toLowerCase())]]) assert.ok(parseArgs(bad).error, bad.join(' '));
});

test('pause: every market on the chain, also one somebody else created', async () => {
  const c = chain();
  c.count = 15;
  c.paused.add(4);
  const steps = stepsFor(args('pause'), await readStatus(c.pub, record));
  assert.equal(steps.length, 14);
  assert.ok(steps.some((s) => s.args[0] === 14n) && !steps.some((s) => s.args[0] === 4n));
  const r = await sendAll({ pub: c.pub, wallet: c.wallet(OWNER), steps, log: () => {} });
  assert.deepEqual(r, { done: 14, failed: 0 });
  assert.equal(c.paused.size, 15);
  assert.equal(stepsFor(args('pause'), await readStatus(c.pub, record)).length, 0);
});

test('pusher: all five relays', async () => {
  const c = chain();
  const steps = stepsFor(args('pusher', NEW), await readStatus(c.pub, record));
  assert.equal(new Set(steps.map((s) => s.address)).size, 5);
  assert.deepEqual(await sendAll({ pub: c.pub, wallet: c.wallet(OWNER), steps, log: () => {} }), { done: 5, failed: 0 });
  assert.equal(stepsFor(args('pusher', NEW), await readStatus(c.pub, record)).length, 0);
});

test('the handover: one contract first, then the rest; the old owner keeps power until the new one accepts', async () => {
  const c = chain();
  const one = stepsFor(args('owner', NEW, '--only', 'eth'), await readStatus(c.pub, record));
  assert.equal(one.length, 1);
  await sendAll({ pub: c.pub, wallet: c.wallet(OWNER), steps: one, log: () => {} });
  let st = await readStatus(c.pub, record);
  assert.equal(st.contracts.find((x) => x.name === 'eth').owner, OWNER);
  await sendAll({ pub: c.pub, wallet: c.wallet(NEW), steps: stepsFor(args('accept'), st), log: () => {} });
  st = await readStatus(c.pub, record);
  assert.equal(st.contracts.find((x) => x.name === 'eth').owner, NEW);
  const rest = stepsFor(args('owner', NEW), st);
  assert.equal(rest.length, 5);
  await sendAll({ pub: c.pub, wallet: c.wallet(OWNER), steps: rest, log: () => {} });
  await sendAll({ pub: c.pub, wallet: c.wallet(NEW), steps: stepsFor(args('accept'), await readStatus(c.pub, record)), log: () => {} });
  assert.ok((await readStatus(c.pub, record)).contracts.every((x) => x.owner === NEW && x.pending === ZERO));
});

test('the dry run sends nothing and says what would fail; one failure does not stop the others', async () => {
  const c = chain();
  const steps = stepsFor(args('pusher', NEW), await readStatus(c.pub, record));
  steps[1].from = NEW;
  assert.deepEqual((await tryAll(c.pub, steps)).map((r) => r.ok), [true, false, true, true, true]);
  assert.equal(c.sent.length, 0);
  assert.deepEqual(await sendAll({ pub: c.pub, wallet: c.wallet(OWNER), steps, log: () => {} }), { done: 4, failed: 1 });
});

test('phone steps name the contract, the function and the values; an unknown name is refused', async () => {
  const st = await readStatus(chain().pub, record);
  const t = phoneText(stepsFor(args('pause'), st)[2], 3);
  assert.match(t, /^3\. pause market 2/);
  assert.match(t, /setMarketPaused: marketId = 2, paused = true/);
  assert.match(t, /0x3557ee87/);
  assert.throws(() => stepsFor(args('owner', NEW, '--only', 'doge'), st), /no contract called "doge"/);
  assert.throws(() => stepsFor(args('pusher', NEW, '--only', 'arena'), st), /no price sender/);
});

test('docs/EMERGENCY.md lists every address and market the tool uses', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'EMERGENCY.md'), 'utf8').toLowerCase();
  for (const a of [record.arena, ...Object.values(record.feeds), ...Object.values(record.ratio.feeds)]) assert.ok(doc.includes(a.address.toLowerCase()), a.address);
  assert.ok(doc.includes(`0 to ${record.markets.length - 1}`));
});
