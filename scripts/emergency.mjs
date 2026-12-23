// EMERGENCY TOOL for Arc MAINNET: pause every market, replace every price sender, or hand over ownership. See docs/EMERGENCY.md.
//
//   node scripts/emergency.mjs status                what every contract says now
//   node scripts/emergency.mjs pause                 pause every market that is open
//   node scripts/emergency.mjs open                  open every paused market again
//   node scripts/emergency.mjs pusher 0xNEW          make 0xNEW the price sender of every relay
//   node scripts/emergency.mjs owner 0xNEW           propose 0xNEW as the new owner of the arena and every relay (step 1 of 2)
//   node scripts/emergency.mjs accept                accept, from the new owner's wallet (step 2 of 2)
//     add   --only arena|btc|eth|sol|ethbtc|solhype  to do one contract (a test)
//
// All of these are a DRY RUN: nothing is sent and no key is read. Each step is tried on the real chain as a question ("would this
// work if the owner sent it now?"), and printed as something to tap in on a phone: contract, function, values.
//
// To really send from this PC, add   --i-understand-this-spends-real-usdc . That needs the owner key in .env, so it works only until the
// owner is moved to the phone. After that use the printed steps on the phone, or the same steps in docs/EMERGENCY.md.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPublicClient, encodeFunctionData, getAddress, http, isAddress, parseAbi } from 'viem';
import { ROOT, NETWORKS, arcChain, setup } from './lib.mjs';

export const SEND_FLAG = '--i-understand-this-spends-real-usdc';
export const ACTIONS = ['status', 'pause', 'open', 'pusher', 'owner', 'accept'];
const ZERO = '0x0000000000000000000000000000000000000000';
export const ABI = parseAbi([
  'function owner() view returns (address)',
  'function pendingOwner() view returns (address)',
  'function pusher() view returns (address)',
  'function marketCount() view returns (uint256)',
  'function marketName(uint256) view returns (string)',
  'function markets(uint256) view returns (address feedA, address feedB, uint32 roundLength, uint32 startOffset, uint128 minStake, bool paused)',
  'function setMarketPaused(uint256 marketId, bool paused)',
  'function setPusher(address newPusher)',
  'function transferOwnership(address newOwner)',
  'function acceptOwnership()',
]);
const FIELD = { setMarketPaused: ['marketId', 'paused'], setPusher: ['newPusher'], transferOwnership: ['newOwner'], acceptOwnership: [] };

/** { action, address, only, send, error } from the command line. */
export function parseArgs(argv) {
  const rest = [...argv];
  const send = rest.includes(SEND_FLAG);
  let only = null;
  const i = rest.indexOf('--only');
  if (i >= 0) only = rest.splice(i, 2)[1]?.toLowerCase() ?? '';
  const words = rest.filter((a) => a !== SEND_FLAG);
  const [action = 'status', address, ...more] = words;
  const no = (error) => ({ error });
  if (!ACTIONS.includes(action)) return no(`I do not know "${action}". Use one of: ${ACTIONS.join(', ')}.`);
  if (more.length || (address && !['pusher', 'owner'].includes(action))) return no(`Too many words after "${action}". Nothing was done.`);
  if (['pusher', 'owner'].includes(action)) {
    if (!address) return no(`"${action}" needs the new address after it.`);
    if (!isAddress(address)) return no(`"${address}" is not a correct address (one character may be wrong). Copy it again.`);
    if (getAddress(address) === ZERO) return no('The zero address is not allowed.');
  }
  if (only === '') return no('--only needs a name after it: arena, btc, eth, sol, ethbtc or solhype.');
  return { action, address: address ? getAddress(address) : null, only, send, error: null };
}

/** What the chain says now. Markets are counted on the chain, so one that somebody else created is included. */
export async function readStatus(pub, deployment) {
  const at = (address, functionName, args = []) => pub.readContract({ address, abi: ABI, functionName, args });
  const contracts = [{ name: 'arena', address: getAddress(deployment.arena.address) }];
  for (const [coin, f] of Object.entries({ ...deployment.feeds, ...(deployment.ratio?.feeds ?? {}) })) contracts.push({ name: coin, address: getAddress(f.address), relay: true });
  const arena = contracts[0].address;
  const count = Number(await at(arena, 'marketCount'));
  const markets = [];
  for (let id = 0; id < count; id++) {
    const [m, name] = [await at(arena, 'markets', [BigInt(id)]), await at(arena, 'marketName', [BigInt(id)])];
    markets.push({ id, name, paused: m[5], feed: getAddress(m[0]) });
    if (!contracts.some((c) => c.address === getAddress(m[0]))) contracts.push({ name: `unknown relay of market ${id}`, address: getAddress(m[0]), unknown: true });
  }
  for (const c of contracts.filter((x) => !x.unknown)) {
    c.owner = getAddress(await at(c.address, 'owner'));
    c.pending = getAddress(await at(c.address, 'pendingOwner'));
    if (c.relay) c.pusher = getAddress(await at(c.address, 'pusher'));
  }
  return { contracts, markets };
}

/** The steps an action needs, in order: [{ contract, address, functionName, args, from, text }]. Steps already done are left out. Pure. */
export function stepsFor({ action, address, only }, status) {
  const list = status.contracts.filter((c) => !c.unknown && (!only || c.name === only));
  if (only && !list.length) throw new Error(`There is no contract called "${only}". Use: ${status.contracts.filter((c) => !c.unknown).map((c) => c.name).join(', ')}.`);
  const step = (c, functionName, args, from, text) => ({ contract: c.name, address: c.address, functionName, args, from, text });
  const arena = list.find((c) => c.name === 'arena');
  switch (action) {
    case 'pause':
    case 'open': {
      if (!arena) throw new Error('Markets are paused on the arena, not on a relay: leave out --only.');
      const paused = action === 'pause';
      return status.markets.filter((m) => m.paused !== paused).map((m) => step(arena, 'setMarketPaused', [BigInt(m.id), paused], arena.owner, `${paused ? 'pause' : 'open'} market ${m.id} (${m.name})`));
    }
    case 'pusher': {
      const relays = list.filter((c) => c.relay);
      if (!relays.length) throw new Error('The arena has no price sender: pick a relay.');
      return relays.filter((c) => c.pusher !== address).map((c) => step(c, 'setPusher', [address], c.owner, `${c.name} relay: price sender becomes ${address}`));
    }
    case 'owner':
      return list.filter((c) => c.owner !== address && c.pending !== address).map((c) => step(c, 'transferOwnership', [address], c.owner, `${c.name}: propose ${address} as the new owner`));
    case 'accept':
      return list.filter((c) => c.pending !== ZERO).map((c) => step(c, 'acceptOwnership', [], c.pending, `${c.name}: ${c.pending} accepts and becomes the owner`));
    default:
      return [];
  }
}

/** One step the way it is tapped in on a phone. */
export function phoneText(s, n, explorer = NETWORKS.mainnet.explorer) {
  const values = FIELD[s.functionName].map((f, i) => `${f} = ${s.args[i]}`).join(', ') || 'no values';
  return [`${n}. ${s.text}`, `     open   ${explorer}/address/${s.address}`, `     Contract > Write contract > ${s.functionName}: ${values}`, `     raw data (only if the explorer is down): ${encodeFunctionData({ abi: ABI, functionName: s.functionName, args: s.args })}`].join('\n');
}

/** Tries every step as a question to the chain. Sends nothing. Returns [{ ok, reason }]. */
export async function tryAll(pub, steps) {
  const out = [];
  for (const s of steps) {
    try {
      await pub.simulateContract({ address: s.address, abi: ABI, functionName: s.functionName, args: s.args, account: s.from });
      out.push({ ok: true });
    } catch (e) { out.push({ ok: false, reason: String(e.shortMessage || e.message).split('\n')[0].slice(0, 160) }); }
  }
  return out;
}

/** Sends every step, one after another. One that fails does not stop the rest (in an emergency every one that works helps). */
export async function sendAll({ pub, wallet, steps, log }) {
  const me = getAddress(wallet.account.address);
  let done = 0;
  for (const [i, s] of steps.entries()) {
    const line = `${i + 1}/${steps.length} ${s.text}`;
    try {
      if (getAddress(s.from) !== me) throw new Error(`only ${s.from} can do this, and this PC holds the key of ${me}. Do it on the phone.`);
      const { request } = await pub.simulateContract({ address: s.address, abi: ABI, functionName: s.functionName, args: s.args, account: wallet.account });
      const hash = await wallet.writeContract(request);
      const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 60_000 });
      if (receipt.status !== 'success') throw new Error(`the transaction failed: ${hash}`);
      done++;
      log(`DONE   ${line}\n       ${hash}`);
    } catch (e) { log(`FAILED ${line}\n       ${String(e.shortMessage || e.message).split('\n')[0].slice(0, 200)}`); }
  }
  return { done, failed: steps.length - done };
}

export function statusText(status, record) {
  const lines = ['contract   owner                                       proposed owner                              price sender'];
  for (const c of status.contracts) {
    if (c.unknown) { lines.push(`${c.name}: ${c.address}   NOT IN OUR RECORD`); continue; }
    lines.push(`${c.name.padEnd(10)} ${c.owner}  ${(c.pending === ZERO ? '-' : c.pending).padEnd(42)}  ${c.pusher ?? '-'}`);
  }
  const open = status.markets.filter((m) => !m.paused);
  lines.push(`markets: ${status.markets.length} (record: ${record.markets.length}), open: ${open.map((m) => m.id).join(', ') || 'none'}, paused: ${status.markets.filter((m) => m.paused).map((m) => m.id).join(', ') || 'none'}`);
  return lines.join('\n');
}

async function main() {
  const log = (l) => console.log(l);
  const args = parseArgs(process.argv.slice(2));
  if (args.error) { log(`STOP: ${args.error}`); process.exitCode = 1; return; }
  const net = NETWORKS.mainnet;
  const pub = createPublicClient({ chain: arcChain(net, net.rpc), transport: http(net.rpc, { timeout: 20_000, retryCount: 4 }), batch: { multicall: false } });
  if ((await pub.getChainId()) !== net.id) throw new Error('this is not Arc mainnet');
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'arc-mainnet.json'), 'utf8'));
  log(args.send ? '*** LIVE: this sends real transactions on Arc mainnet ***' : '--- DRY RUN: nothing is sent, no key is read ---');
  const status = await readStatus(pub, record);
  log(statusText(status, record));
  if (args.action === 'status') return;

  const steps = stepsFor(args, status);
  if (!steps.length) { log('\nNothing to do: it is already so.'); return; }
  if (args.send) {
    const { wallet } = setup('mainnet');
    if ((await wallet.getChainId()) !== net.id) throw new Error('ARC_MAINNET_RPC_URL is not Arc mainnet');
    log(`\nsending ${steps.length} transactions from ${wallet.account.address}`);
    const r = await sendAll({ pub, wallet, steps, log });
    log(`\n${r.done} done, ${r.failed} failed. Now:`);
    log(statusText(await readStatus(pub, record), record));
    if (r.failed) process.exitCode = 1;
    return;
  }
  const results = await tryAll(pub, steps);
  log(`\n${steps.length} steps, from the wallet ${[...new Set(steps.map((s) => s.from))].join(' and ')}:\n`);
  steps.forEach((s, i) => log(`${phoneText(s, i + 1)}\n     tried now: ${results[i].ok ? 'would work' : `WOULD FAIL (${results[i].reason})`}\n`));
  const bad = results.filter((r) => !r.ok).length;
  log(bad ? `${bad} of ${steps.length} steps would fail.` : `All ${steps.length} steps would work. Nothing was sent.`);
  if (bad) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main().catch((e) => { console.log(`STOP: ${String(e.shortMessage || e.message).split('\n')[0]}`); process.exitCode = 1; });
