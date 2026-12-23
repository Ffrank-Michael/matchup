// Tries runner/marketDesk.mjs with real transactions on a private chain on this PC (anvil), with fake USDC and throwaway keys.
//   node scripts/try-desk-local.mjs      (needs Foundry, and "forge build" once for the fake USDC)
// It never connects to Arc, reads no key file and no .env. It starts its own anvil and stops only that one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createPublicClient, createWalletClient, http, parseEther } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { NETWORKS, ROOT, arcChain } from './lib.mjs';
import { compileEvents } from './deploy-events-testnet.mjs';
import { CHAIN_ID, ROLES, decide, openState, pass } from '../runner/marketDesk.mjs';

const START = Date.parse('2026-12-24T09:00:00Z') / 1000;
const HOUR = 3600, DAY = 24 * HOUR;
const rpc = 'http://127.0.0.1:8597';
const check = (ok, what) => { if (!ok) throw new Error(`CHECK FAILED: ${what}`); console.log(`ok   ${what}`); };
const node = spawn('anvil', ['--port', '8597', '--chain-id', String(CHAIN_ID), '--timestamp', String(START), '--silent'], { stdio: 'ignore' });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-local-'));
try {
  for (let i = 0; ; i++) { try { await fetch(rpc, { method: 'POST', body: '{}' }); break; } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 200)); } }
  const chain = arcChain(NETWORKS.testnet, rpc), transport = http(rpc);
  const real = createPublicClient({ chain, transport, pollingInterval: 50 });
  // this private chain has no Multicall3: read one by one
  const pub = { ...real, multicall: ({ contracts }) => Promise.all(contracts.map((c) => real.readContract(c))) };
  const owner = privateKeyToAccount('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'); // anvil's public test key
  const w = createWalletClient({ account: owner, chain, transport });
  const accounts = Object.fromEntries(ROLES.map((r) => [r, privateKeyToAccount(generatePrivateKey())]));
  const player = privateKeyToAccount(generatePrivateKey());
  const done = async (hash) => { const r = await real.waitForTransactionReceipt({ hash }); if (r.status !== 'success') throw new Error('a transaction failed'); return r; };
  const jump = async (t) => { await real.request({ method: 'evm_setNextBlockTimestamp', params: [t] }); await real.request({ method: 'evm_mine', params: [] }); };
  const built = compileEvents();
  const mock = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/out/MockUSDC.sol/MockUSDC.json'), 'utf8'));
  const deploy = async (abi, bytecode, args = []) => (await done(await w.deployContract({ abi, bytecode, args }))).contractAddress;
  const usdc = await deploy(mock.abi, mock.bytecode.object);
  const market = await deploy(built.market.abi, built.market.bytecode, [usdc, owner.address]);
  const send = async (account, address, abi, functionName, args) => { const { request } = await real.simulateContract({ account, address, abi, functionName, args }); return done(await w.writeContract(request)); };
  const own = (fn, args) => send(owner, market, built.market.abi, fn, args);
  const read = (functionName, args = []) => real.readContract({ address: market, abi: built.market.abi, functionName, args });
  for (const a of [...Object.values(accounts), player]) await done(await w.sendTransaction({ to: a.address, value: parseEther('5') }));
  const feeds = {};
  const price = { BTC: 86_640, ETH: 2_913, SOL: 121.7 };
  for (const c of Object.keys(price)) {
    feeds[c] = await deploy(built.feed.abi, built.feed.bytecode, [accounts.pricer.address, 8, `TEST PRICES - NOT REAL DATA / Chainlink stand-in ${c}/USD`]);
    await send(accounts.pricer, feeds[c], built.feed.abi, 'setPrice', [BigInt(price[c] * 100) * 1_000_000n]);
    await own('setCreatorFeed', [feeds[c], true]);
  }
  for (const who of [owner.address, player.address]) await done(await w.writeContract({ address: usdc, abi: mock.abi, functionName: 'mint', args: [who, 40_000_000n] }));
  await send(owner, usdc, mock.abi, 'approve', [market, 40_000_000n]);
  await own('depositVault', [40_000_000n]);
  await own('setCreator', [accounts.creator.address, accounts.resolver.address, { maxOpen: 12, maxPerDay: 5, maxLoss: 5_000_000n, maxStake: 2_000_000n }]);

  const state = openState(path.join(dir, 'state.json'));
  const alerts = [];
  const sources = {
    readCoin: async (c) => price[c], readOdds: async (o) => (o ? 4000 : null),
    readResult: async (m, now) => (/unemployment/.test(m.question) && now > m.resultTime ? { ok: true, yes: true, detail: 'both 4.0' } : { ok: false, wait: false, detail: 'by hand' }),
  };
  const run = () => pass({ pub, wallet: w, contract: market, feeds, state, accounts, send: true, sources, log: () => {}, alert: async (type, key, message) => { alerts.push({ type, key, message }); } });

  let did = await run();
  check(did.created.length === 3 && Number(await read('marketCount')) === 3, `the first pass opened three weekly markets (${did.created.join(', ')})`);
  check(did.drafts.length > 0 && Object.values(state.st.drafts).every((d) => d.status === 'waiting'), `it suggested ${did.drafts.length} ideas and created none`);
  did = await run();
  check(did.done.length === 0, 'a second pass sends nothing');

  const [id, draft] = Object.entries(state.st.drafts).find(([, d]) => d.key === 'us-jobs-dec');
  decide(state, id, true, null, START);
  await run();
  check(Number(await read('marketCount')) === 4 && (await read('getMarket', [3n]))[0].question === draft.question, 'the draft you approved became a market');
  const openCount = Number(await read('creatorOpen'));

  const refused = async (what, account, address, abi, fn, args) => { let ok = false; try { await real.simulateContract({ account, address, abi, functionName: fn, args }); } catch { ok = true; } check(ok, what); };
  for (const r of ROLES) {
    await refused(`the ${r} key cannot withdraw vault money`, accounts[r], market, built.market.abi, 'withdrawVault', [accounts[r].address, 1n]);
    await refused(`the ${r} key cannot rule on a challenge`, accounts[r], market, built.market.abi, 'ruleOnChallenge', [3n, true, 'https://x']);
    await refused(`the ${r} key cannot cancel a market`, accounts[r], market, built.market.abi, 'cancelMarket', [3n]);
  }

  await send(player, usdc, mock.abi, 'approve', [market, 40_000_000n]);
  await send(player, market, built.market.abi, 'placeCall', [0n, true, 1_000_000n, 0n]);
  const btcEnd = Number((await read('getMarket', [0n]))[0].resultTime);
  await jump(btcEnd - 3 * DAY + HOUR);
  did = await run();
  check(did.created.length === 3, 'the next week is open before this week stops taking calls');
  price.BTC = 90_000;
  await jump(btcEnd - 600);
  await run();
  await jump(btcEnd + 60);
  did = await run();
  check(did.done.filter((d) => d === 'settleFromFeed').length === 3 && Number(await read('currentStatus', [0n])) === 3, 'prices were written before the result, and the markets were settled (Bitcoin: YES)');
  await send(player, market, built.market.abi, 'claim', [0n]);
  check(true, 'the player claimed');

  const jobsEnd = Number((await read('getMarket', [3n]))[0].resultTime);
  await jump(jobsEnd + 120);
  await run();
  check(Number(await read('currentStatus', [3n])) === 1, 'with two agreeing sources the result was posted, and can be challenged for 24 hours');
  const before = Number(await read('creatorOpen'));
  await jump(jobsEnd + DAY + 600);
  await run();
  check(Number(await read('currentStatus', [3n])) === 3 && Number(await read('creatorOpen')) < before + 3, 'after 24 hours the desk wrote it down as final');
  check(openCount === 4 && (await real.readContract({ address: usdc, abi: mock.abi, functionName: 'balanceOf', args: [market] })) >= (await read('vaultFree')) + (await read('reserved')), 'the contract still holds all the money its books say');
  console.log(`all good (${alerts.length} alerts would have gone to the phone)`);
} finally { node.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
