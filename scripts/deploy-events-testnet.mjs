// Matchup: put EventMarket on Arc TESTNET and rehearse it. TESTNET ONLY: it stops unless the chain id is 5042002, the RPC address is
// fixed in this file, and there is no mainnet option.
//
//   node scripts/deploy-events-testnet.mjs --make-wallets   makes four new test wallets (once); prints only their addresses
//   node scripts/deploy-events-testnet.mjs                  DRY RUN: checks everything and shows the plan. Sends nothing.
//   node scripts/deploy-events-testnet.mjs --send           does every step that is due now, then says when to run it again
//   node scripts/deploy-events-testnet.mjs --verify         publishes the source on the testnet explorer (no transaction)
//   node scripts/deploy-events-testnet.mjs --post <market key> yes|no --evidence <link> [--send]
//                                                           the resolver posts the result of a type B market
//
// Safe to run again: each transaction is written to deployments/arc-testnet-events.json BEFORE it is sent, so a step is never done twice.
// Wallets: owner, resolver and two test players, in wallets/events-testnet.json (ignored by git). Keys are never printed.
// It does not read or change .env, and it does not use the runner's or the live site's wallets or contracts.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createPublicClient, encodeDeployData, encodeFunctionData, formatUnits, http, keccak256, parseEventLogs } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { NETWORKS, ROOT, arcChain } from './lib.mjs';
import { normalise } from './compile.mjs';
import {
  BOND, IDEA_MARKETS, LOSS_LIMIT, MAX_STAKE, MIN_CALL, cancelMarket, problemsWith, shortFeedMarket, shortResolverMarket, toTerms,
} from './event-markets.mjs';

export const CHAIN_ID = 5042002;
const FAUCET = 'https://faucet.circle.com';
const ROLES = ['owner', 'resolver', 'player1', 'player2'];
const COINS = { BTC: 'tBTCUSD', ETH: 'tETHUSD' };
const PRICE_WINDOW = 50 * 60; // push a type A price in the last 50 minutes before its result time
const CHALLENGE_WINDOW = 24 * 3600;

// What each wallet must hold before the first transaction (USDC, 6 decimals; it also pays the gas).
// Vault: 5 idea markets + 2 rehearsal markets open at once = 7 x 5. The cancelled market gives its 5 back first.
export const VAULT = LOSS_LIMIT * 7n;
export const NEED = { owner: VAULT + 2_000_000n, resolver: 1_000_000n, player1: 5_000_000n, player2: 5_000_000n };

const usd = (x) => `${formatUnits(x, 6)} USDC`;
const iso = (t) => `${new Date(Number(t) * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
class Stop extends Error {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const erc20 = [
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bool' }] },
];

// ---------------------------------------------------------------- wallets

export function makeWallets(file) {
  if (fs.existsSync(file)) throw new Stop(`${file} already exists. Nothing was changed.`);
  try { execFileSync('git', ['check-ignore', '-q', file], { cwd: ROOT, stdio: 'ignore' }); } catch {
    throw new Stop(`${file} is not ignored by git, so the keys could be committed. Nothing was changed.`);
  }
  const out = {};
  for (const role of ROLES) {
    const key = generatePrivateKey();
    out[role] = { address: privateKeyToAccount(key).address, key };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  return Object.fromEntries(ROLES.map((r) => [r, out[r].address]));
}

export function loadWallets(file) {
  if (!fs.existsSync(file)) throw new Stop('No test wallets yet. Run: node scripts/deploy-events-testnet.mjs --make-wallets');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const accounts = Object.fromEntries(ROLES.map((r) => [r, privateKeyToAccount(raw[r].key)]));
  if (new Set(ROLES.map((r) => accounts[r].address)).size !== ROLES.length) throw new Stop('The four wallets must be different.');
  return accounts;
}

// ---------------------------------------------------------------- contracts

const CONTRACTS = [
  'contracts/EventMarket.sol', 'contracts/LmsrMath.sol', 'contracts/mocks/MockPriceFeed.sol', 'contracts/interfaces/AggregatorV3Interface.sol',
];

/** Compiled here with the settings of foundry.toml, so the explorer can be given exactly what was deployed. */
export function compileEvents() {
  const solc = createRequire(import.meta.url)('solc');
  if (!solc.version().startsWith('0.8.28')) throw new Stop(`Expected solc 0.8.28, got ${solc.version()}`);
  const read = (name) => {
    const file = name.startsWith('@openzeppelin/') ? path.join(ROOT, 'node_modules', name)
      : name.startsWith('solady/') ? path.join(ROOT, 'node_modules', 'solady', 'src', name.slice(7)) : path.join(ROOT, name);
    return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  };
  const settings = (outputs) => ({ optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun', outputSelection: { '*': { '*': outputs } } });
  const compile = (sources) => {
    const input = {
      language: 'Solidity', sources, settings: settings(['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences']),
    };
    const out = JSON.parse(solc.compile(JSON.stringify(input), { import: (n) => { try { return { contents: read(n) }; } catch { return { error: `not found: ${n}` }; } } }));
    const errors = (out.errors || []).filter((e) => e.severity === 'error');
    if (errors.length) throw new Stop(`Compile failed:\n${errors.map((e) => e.formattedMessage).join('\n')}`);
    return out;
  };
  // one build per contract, so each one's explorer input holds only the files it uses
  const build = (file, name) => {
    const out = compile({ [file]: { content: read(file) } });
    const c = out.contracts[file][name];
    return {
      name: `${file}:${name}`,
      abi: c.abi,
      bytecode: `0x${c.evm.bytecode.object}`,
      deployedBytecode: `0x${c.evm.deployedBytecode.object}`,
      immutableReferences: c.evm.deployedBytecode.immutableReferences || {},
      standardInput: {
        language: 'Solidity',
        sources: Object.fromEntries(Object.keys(out.sources).map((n) => [n, { content: read(n) }])),
        settings: settings(['abi', 'evm.bytecode', 'evm.deployedBytecode', 'evm.methodIdentifiers', 'metadata']),
      },
    };
  };
  return { market: build(CONTRACTS[0], 'EventMarket'), feed: build(CONTRACTS[2], 'MockPriceFeed') };
}

/** The commit the contracts are built from. `clean` is false when a contract file differs from it. */
function sourceCommit() {
  const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' }).trim();
  const changed = git('status', '--porcelain', '--', ...CONTRACTS, 'scripts/event-markets.mjs', 'scripts/deploy-events-testnet.mjs', 'package-lock.json');
  return { commit: git('rev-parse', 'HEAD'), branch: git('branch', '--show-current'), clean: changed === '' };
}

// ---------------------------------------------------------------- public data

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 5) throw new Stop(`Could not read ${new URL(url).host} (${e.cause?.code || e.message}). Run it again.`);
      await sleep(1500 * attempt);
    }
  }
}

/** Polymarket's YES price for one question, in basis points. */
export async function readOdds({ slug, question }) {
  const [event] = await getJson(`https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(slug)}`);
  const m = event?.markets?.find((x) => x.question === question && x.active && !x.closed);
  const yes = m ? Number(JSON.parse(m.outcomePrices)[0]) : NaN;
  if (!(yes > 0 && yes < 1)) throw new Stop(`No live odds for "${question}".`);
  return Math.round(yes * 10_000);
}

/** A real exchange price (Bitfinex last trade) with 8 decimals. It only fills the TEST feed. */
export async function readPrice(coin) {
  const t = await getJson(`https://api-pub.bitfinex.com/v2/ticker/${COINS[coin]}`);
  const last = Number(t?.[6]);
  if (!(last > 0)) throw new Stop(`No ${coin} price.`);
  return BigInt(Math.round(last * 100)) * 1_000_000n;
}

// ---------------------------------------------------------------- the run

/** Everything outside this file comes in through `ctx`, so the whole run can be tried on a local chain. */
export function createRun(ctx) {
  const { pub, chain, accounts, usdc, stateFile, built, odds = readOdds, price = readPrice, log = console.log } = ctx;
  const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : ctx.initial ?? null; // initial: a first run, not on disk yet
  const save = () => {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, `${JSON.stringify(st, null, 2)}\n`);
  };
  const now = async () => Number((await pub.getBlock()).timestamp);
  const balance = (who) => pub.readContract({ address: usdc, abi: erc20, functionName: 'balanceOf', args: [who] });
  const read = (functionName, args = []) => pub.readContract({ address: st.eventMarket.address, abi: built.market.abi, functionName, args });

  async function checkChain() {
    const id = await pub.getChainId();
    if (id !== CHAIN_ID || chain.id !== CHAIN_ID) throw new Stop(`REFUSED: this is chain ${id}. This script only runs on Arc testnet (${CHAIN_ID}).`);
  }

  /** Sends one transaction once. The signed transaction is saved first; a repeat only waits for it (and sends the same one again if it got lost). */
  async function tx(step, role, { to, data }) {
    let rec = st.txs[step];
    if (rec?.done) return pub.getTransactionReceipt({ hash: rec.hash });
    if (!rec) {
      await checkChain();
      const account = accounts[role];
      const nonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
      const gas = await pub.estimateGas({ account: account.address, to, data });
      const fees = await pub.estimateFeesPerGas();
      const raw = await account.signTransaction({
        type: 'eip1559', chainId: CHAIN_ID, nonce, to, data, value: 0n, gas: (gas * 12n) / 10n,
        maxFeePerGas: fees.maxFeePerGas * 2n, maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      });
      rec = { hash: keccak256(raw), raw };
      st.txs[step] = rec;
      save();
    }
    let receipt;
    for (let i = 0; !receipt; i++) {
      if (i % 20 === 0) await pub.sendRawTransaction({ serializedTransaction: rec.raw }).catch(() => {}); // already known is fine
      receipt = await pub.getTransactionReceipt({ hash: rec.hash }).catch(() => null);
      if (!receipt) {
        if (i > 120) throw new Stop(`${step}: no answer for ${rec.hash} yet. Run the same command again; it will not be sent twice.`);
        await sleep(500);
      }
    }
    if (receipt.status !== 'success') {
      st.failed = [...(st.failed || []), { step, hash: rec.hash }];
      delete st.txs[step];
      save();
      throw new Stop(`${step} failed on-chain: ${chain.blockExplorers.default.url}/tx/${rec.hash}`);
    }
    st.txs[step] = { hash: rec.hash, block: Number(receipt.blockNumber), done: true };
    save();
    log(`   ${step}: ${rec.hash}`);
    return receipt;
  }
  const call = (step, role, functionName, args) => tx(step, role, { to: st.eventMarket.address, data: encodeFunctionData({ abi: built.market.abi, functionName, args }) });
  const token = (step, role, functionName, args) => tx(step, role, { to: usdc, data: encodeFunctionData({ abi: erc20, functionName, args }) });

  // ---- pieces ----

  async function vault(label) {
    const [free, reserved, bal] = await Promise.all([read('vaultFree'), read('reserved'), balance(st.eventMarket.address)]);
    st.vault.push({ label, time: await now(), free: usd(free), reserved: usd(reserved), balance: usd(bal) });
    save();
    log(`   vault, ${label}: free ${usd(free)} | reserved for players and open markets ${usd(reserved)} | contract balance ${usd(bal)}`);
    if (bal < free + reserved) throw new Stop('The contract holds less than its books say. Stop and look into this.');
  }

  /** Test money: the richer wallets fill up the poorer ones, so not every wallet needs the faucet. */
  async function fund() {
    if (st?.funded) return;
    const have = {};
    for (const r of ROLES) have[r] = await balance(accounts[r].address);
    const total = ROLES.reduce((s, r) => s + have[r], 0n);
    const need = ROLES.reduce((s, r) => s + NEED[r], 0n);
    return { have, total, need, enough: total >= need };
  }

  async function sendFunding(f) {
    const have = { ...f.have };
    for (const to of ROLES) {
      for (const from of ROLES) {
        const spare = have[from] - NEED[from] - 20_000n; // leave a little for gas
        const missing = NEED[to] - have[to];
        if (from === to || missing <= 0n || spare <= 0n) continue;
        const amount = missing < spare ? missing : spare;
        await token(`fund ${to} from ${from}`, from, 'transfer', [accounts[to].address, amount]);
        have[from] -= amount;
        have[to] += amount;
      }
    }
    st.funded = true;
    save();
  }

  async function deploy(step, contract, args) {
    const receipt = await tx(step, 'owner', { data: encodeDeployData({ abi: contract.abi, bytecode: contract.bytecode, args }) });
    const code = await pub.getCode({ address: receipt.contractAddress });
    if (normalise(code, contract.immutableReferences) !== normalise(contract.deployedBytecode, contract.immutableReferences)) {
      throw new Stop(`${step}: the code on-chain is not the code that was compiled.`);
    }
    return { address: receipt.contractAddress, tx: receipt.transactionHash, block: Number(receipt.blockNumber) };
  }

  async function pushPrice(coin, step) {
    if (st.txs[step]?.done) return;
    const p = await price(coin);
    await tx(step, 'owner', { to: st.feeds[coin].address, data: encodeFunctionData({ abi: built.feed.abi, functionName: 'setPrice', args: [p] }) });
    log(`   test ${coin} price set to ${formatUnits(p, 8)}`);
  }

  async function create(m) {
    if (st.markets[m.key]?.id !== undefined) return st.markets[m.key];
    const bad = problemsWith(m, await now());
    if (bad.length) throw new Stop(bad.join('\n'));
    const terms = toTerms(m, { feeds: { BTC: st.feeds.BTC.address, ETH: st.feeds.ETH.address }, resolver: accounts.resolver.address });
    const receipt = await call(`create ${m.key}`, 'owner', 'createMarket', [terms]);
    const [event] = parseEventLogs({ abi: built.market.abi, eventName: 'MarketCreated', logs: receipt.logs });
    st.markets[m.key] = {
      id: Number(event.args.marketId), type: m.type, testPrices: m.type === 'A', question: m.question, coin: m.coin, startYes: `${m.startYesBps / 100}%`,
      oddsFrom: m.oddsFrom, lockTime: m.lockTime, resultTime: m.resultTime, deadline: m.deadline, tx: receipt.transactionHash,
    };
    save();
    log(`   market ${event.args.marketId}: ${m.question} (starts at ${m.startYesBps / 100}%, calls stop ${iso(m.lockTime)})`);
    return st.markets[m.key];
  }

  async function placeCall(key, role, yes, amount) {
    const step = `${key}: ${role} calls ${yes ? 'YES' : 'NO'}`;
    if (st.txs[step]?.done) return;
    const { id } = st.markets[key];
    await token(`${step} (approve)`, role, 'approve', [st.eventMarket.address, amount]);
    if (!st.txs[step]) {
      const [shares, payout, newPrice] = await read('quoteCall', [BigInt(id), accounts[role].address, yes, amount]);
      log(`   ${step} with ${usd(amount)}: pays ${usd(payout)} if right, price goes to ${(Number(newPrice) / 1e16).toFixed(1)}%`);
      await call(step, role, 'placeCall', [BigInt(id), yes, amount, shares]);
    } else await call(step, role, 'placeCall', [BigInt(id), yes, amount, 0n]); // only waits for the one already signed
  }

  /** The two test players claim whatever is theirs. */
  async function claimAll(key) {
    const { id } = st.markets[key];
    const paid = {};
    for (const role of ['player1', 'player2']) {
      const step = `${key}: ${role} claims`;
      const [due, fee] = await read('claimable', [BigInt(id), accounts[role].address]);
      if (due > 0n) {
        await call(step, role, 'claim', [BigInt(id)]);
        paid[role] = `${usd(due)} (fee ${usd(fee)})`;
      } else if (!st.txs[step]) paid[role] = 'nothing (wrong side)';
      if (paid[role]) log(`   ${key}: ${role} gets ${paid[role]}`);
    }
    return paid;
  }

  const status = async (key) => ['Open', 'Proposed', 'Challenged', 'Yes', 'No', 'Refunded'][await read('currentStatus', [BigInt(st.markets[key].id)])];

  async function ideasWithOdds() {
    const out = [];
    for (const m of IDEA_MARKETS) {
      out.push({ ...m, startYesBps: await odds(m.odds), oddsFrom: `Polymarket, ${new Date().toISOString().slice(0, 16)}Z` });
    }
    return out;
  }

  // ---- the steps of --send ----

  async function setUp() {
    log('\n== 1. Contracts');
    st.eventMarket ??= await deploy('deploy EventMarket', built.market, [usdc, accounts.owner.address]);
    save();
    st.feeds ??= {};
    for (const coin of Object.keys(COINS)) {
      const label = `TEST PRICES - NOT REAL DATA / Chainlink stand-in ${coin}/USD`;
      st.feeds[coin] ??= { ...(await deploy(`deploy test feed ${coin}`, built.feed, [accounts.owner.address, 8, label])), label };
      save();
      await pushPrice(coin, `first test price ${coin}`);
    }
    log(`   EventMarket ${st.eventMarket.address}`);
    log('\n== 2. Vault');
    await token('approve the vault deposit', 'owner', 'approve', [st.eventMarket.address, VAULT]);
    await call('deposit into the vault', 'owner', 'depositVault', [VAULT]);
  }

  async function rehearseCancel() {
    if (st.done.cancel) return;
    log('\n== 3. Rehearsal: a cancelled market');
    const key = 'rehearsal-cancel';
    if (!st.txs[`create ${key}`]) await vault('before the cancelled market');
    await create(cancelMarket(await now()));
    await placeCall(key, 'player1', true, 1_000_000n);
    await placeCall(key, 'player2', false, 1_500_000n);
    if (!st.txs[`${key}: cancel`]) await vault('with two calls in it');
    await call(`${key}: cancel`, 'owner', 'cancelMarket', [BigInt(st.markets[key].id)]);
    st.markets[key].paid = await claimAll(key);
    await vault('after the cancel and both refunds');
    st.done.cancel = true;
    save();
  }

  async function openShortMarkets() {
    if (st.done.short) return;
    log('\n== 4. Rehearsal: two short markets');
    if (!st.txs['create rehearsal-a']) await vault('before the two short markets');
    if (!st.markets['rehearsal-a']) {
      const round = await pub.readContract({ address: st.feeds.BTC.address, abi: built.feed.abi, functionName: 'latestRoundData' });
      await create(shortFeedMarket(await now(), round[1]));
    }
    if (!st.markets['rehearsal-b']) await create(shortResolverMarket(await now()));
    for (const key of ['rehearsal-a', 'rehearsal-b']) {
      await placeCall(key, 'player1', true, MAX_STAKE);
      await placeCall(key, 'player2', false, MAX_STAKE);
    }
    await vault('with calls on both sides of both markets');
    st.done.short = true;
    save();
  }

  async function openIdeas() {
    if (st.done.ideas) return;
    log('\n== 5. The five idea markets');
    for (const m of await ideasWithOdds()) await create(m);
    st.done.ideas = true;
    await vault('with all markets open');
  }

  /** Type A: a price just before the result time, then settle, then claims. */
  async function feedSteps(key) {
    const m = st.markets[key];
    if (m.finished) return;
    const t = await now();
    if (t < m.resultTime && t >= Math.max(m.lockTime, m.resultTime - PRICE_WINDOW)) await pushPrice(m.coin, `${key}: test price before the result`);
    if (t <= m.resultTime) return;
    if ((await status(key)) === 'Open') {
      const feed = { address: st.feeds[m.coin].address, abi: built.feed.abi };
      let [round, answer, , updated] = await pub.readContract({ ...feed, functionName: 'latestRoundData' });
      while (Number(updated) > m.resultTime) [round, answer, , updated] = await pub.readContract({ ...feed, functionName: 'getRoundData', args: [round - 1n] });
      if (Number(updated) + 3600 < m.resultTime) {
        log(`   ${key}: no test price in the hour before the result. Everyone can claim a refund after ${iso(m.deadline)}.`);
        return;
      }
      await vault(`before ${key} is settled`);
      await call(`${key}: settle from the feed`, 'owner', 'settleFromFeed', [BigInt(m.id), round]);
      m.resultPrice = formatUnits(answer, 8);
    }
    m.result = await status(key);
    m.paid = await claimAll(key);
    m.finished = true;
    await vault(`after ${key} (${m.result}) and the claims`);
  }

  async function firstBlockAt(time) {
    let hi = (await pub.getBlock()).number;
    let lo = hi > 200_000n ? hi - 200_000n : 0n;
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      if (Number((await pub.getBlock({ blockNumber: mid })).timestamp) >= time) hi = mid;
      else lo = mid + 1n;
    }
    return lo;
  }

  async function rehearsalB() {
    const key = 'rehearsal-b';
    const m = st.markets[key];
    if (m.finished) return;
    if ((await now()) < m.resultTime + 5) return;
    if ((await status(key)) === 'Open') {
      const block = await firstBlockAt(m.resultTime);
      m.evidence = `${chain.blockExplorers.default.url}/block/${block}`;
      log(`   ${key}: first block is ${block}, so the result is ${block % 2n === 0n ? 'YES' : 'NO'}`);
      await vault(`before the ${key} result is posted`);
      await call(`${key}: post the result`, 'resolver', 'postResult', [BigInt(m.id), block % 2n === 0n, m.evidence]);
      m.postedAt = Number((await read('getMarket', [BigInt(m.id)]))[1].proposedAt);
      save();
    }
    const s = await status(key);
    if (s === 'Proposed') {
      log(`   ${key}: the result can be challenged until ${iso(m.postedAt + CHALLENGE_WINDOW)}`);
      return;
    }
    if (s === 'Challenged') return;
    m.result = s;
    m.paid = await claimAll(key);
    m.finished = true;
    await vault(`after ${key} (${m.result}) and the claims`);
  }

  function nextRun(t) {
    const due = [];
    for (const [key, m] of Object.entries(st.markets)) {
      if (m.finished || key === 'rehearsal-cancel') continue;
      if (m.type === 'A') {
        const from = Math.max(m.lockTime, m.resultTime - PRICE_WINDOW);
        if (t < m.resultTime && !st.txs[`${key}: test price before the result`]) due.push([from, `${key}: set the test price (between ${iso(from)} and ${iso(m.resultTime)}, or it is refunded)`]);
        else due.push([m.resultTime + 1, `${key}: settle`]);
      } else if (key === 'rehearsal-b') due.push(m.postedAt ? [m.postedAt + CHALLENGE_WINDOW, `${key}: finish it after the 24-hour challenge window`] : [m.resultTime + 5, `${key}: post the result`]);
      else if (st.txs[`${key}: post the result`]) continue; // posted: 24 hours later it is final and players can claim
      else due.push([m.resultTime,`${key}: post the result with --post (until ${iso(m.deadline)})`]);
    }
    return due.sort((a, b) => a[0] - b[0]);
  }

  // ---- commands ----

  async function dryRun() {
    await checkChain();
    const t = await now();
    const src = sourceCommit();
    log(`DRY RUN. Nothing is sent.\nChain ${CHAIN_ID} (${chain.name}), chain time ${iso(t)}`);
    log(`Source: branch ${src.branch}, commit ${src.commit}${src.clean ? '' : ' + UNCOMMITTED changes (--send will refuse until they are committed)'}`);
    log(`EventMarket: ${(built.market.deployedBytecode.length - 2) / 2} bytes (limit 24576)`);
    const fees = await pub.getGasPrice();
    // gas measured on a local chain for the whole first run
    log(`Gas: about ${formatUnits(16_000_000n * fees, 18)} test USDC for all steps at today's price`);

    log('\nWallets');
    const f = await fund();
    if (f) {
      for (const r of ROLES) log(`  ${r.padEnd(9)}${accounts[r].address}  has ${usd(f.have[r])}, needs ${usd(NEED[r])}`);
      log(`  together: ${usd(f.total)} of ${usd(f.need)}${f.enough ? ' (enough; the script shares it out)' : ''}`);
    } else log('  already funded');

    log(`\nEvery market: vault loses at most ${usd(LOSS_LIMIT)}, smallest call ${usd(MIN_CALL)}, at most ${usd(MAX_STAKE)} per wallet, type B bond ${usd(BOND)}`);
    const show = (m) => {
      log(`\n  [${m.key}]${m.idea ? ` idea ${m.idea}` : ''} type ${m.type}${m.type === 'A' ? ' (TEST PRICES)' : ''}, starts at YES ${m.startYesBps / 100}%${m.oddsFrom ? ` (${m.oddsFrom})` : ''}`);
      log(`  Q: ${m.question}\n  Rules: ${m.rules}`);
      log(`  Source: ${m.type === 'A' ? 'our test feed on Arc testnet' : m.source}`);
      log(`  Calls stop ${iso(m.lockTime)} | result ${iso(m.resultTime)} | deadline ${iso(m.deadline)}`);
    };
    const ideas = await ideasWithOdds();
    const shorts = [cancelMarket(t), shortFeedMarket(t, await price('BTC')), shortResolverMarket(t)];
    log('\nFirst the three rehearsal markets (times count from when you send):');
    shorts.forEach(show);
    log('\nThen the five idea markets:');
    ideas.forEach(show);
    const bad = [...shorts, ...ideas].flatMap((m) => problemsWith(m, t));
    if (bad.length) throw new Stop(`\nProblems:\n${bad.join('\n')}`);
    log('\nAll market settings are within the contract\'s limits.');
    if (st) log(`\nAlready started: see ${path.relative(ROOT, stateFile)}`);
    if (f && !f.enough) log(faucetText(f));
  }

  const faucetText = (f) => {
    const drops = Number((f.need - f.total + 19_999_999n) / 20_000_000n);
    const poorest = ['owner', 'player1', 'player2', 'resolver'].slice(0, Math.max(1, drops));
    return `\nTEST USDC NEEDED: ${usd(f.need - f.total)} more. The faucet usually gives 20 per address: ${FAUCET} (choose Arc Testnet, USDC)\n`
      + poorest.map((r) => `  ${r}: ${accounts[r].address}`).join('\n');
  };

  async function send() {
    await checkChain();
    if (!st) throw new Stop('internal: no state');
    const f = await fund();
    if (f && !f.enough && !Object.keys(st.txs).length) throw new Stop(`${faucetText(f)}\nNothing was sent.`);
    if (f) { log('\n== 0. Sharing out the test USDC'); await sendFunding(f); }
    await setUp();
    await rehearseCancel();
    await openShortMarkets();
    await openIdeas();
    log('\n== 6. What is due now');
    for (const [key, m] of Object.entries(st.markets)) if (m.type === 'A') await feedSteps(key);
    await rehearsalB();
    const due = nextRun(await now());
    log('\nNext:');
    for (const [time, what] of due) log(`  ${iso(time)}  ${what}`);
    return { due, state: st };
  }

  async function post(key, yes, evidence, sending) {
    await checkChain();
    const m = st?.markets[key];
    if (!m || m.type !== 'B' || key.startsWith('rehearsal')) throw new Stop(`"${key}" is not a type B idea market.`);
    if (!/^https:\/\/\S+$/.test(evidence || '')) throw new Stop('--evidence needs an https link.');
    if ((await now()) < m.resultTime) throw new Stop(`Too early: the result can be posted from ${iso(m.resultTime)}.`);
    log(`Market ${m.id}: ${m.question}\nResult: ${yes ? 'YES' : 'NO'}\nEvidence: ${evidence}`);
    if (!sending) { log('DRY RUN. Add --send to post it. It cannot be changed afterwards.'); return; }
    await call(`${key}: post the result`, 'resolver', 'postResult', [BigInt(m.id), yes, evidence]);
  }

  return { dryRun, send, post, state: st };
}

// ---------------------------------------------------------------- explorer

async function verify(st, built, explorer, log = console.log) {
  const status = async (a) => {
    try { const r = await fetch(`${explorer}/api/v2/smart-contracts/${a}`, { signal: AbortSignal.timeout(15_000) }); return r.ok ? await r.json() : null; } catch { return null; }
  };
  const targets = [['EventMarket', st.eventMarket.address, built.market], ...Object.entries(st.feeds).map(([c, f]) => [`test feed ${c}`, f.address, built.feed])];
  const results = await Promise.all(targets.map(async ([name, address, contract]) => {
    for (let round = 0; round < 4; round++) {
      if ((await status(address))?.is_verified) return [name, address, true];
      const form = new FormData();
      form.append('compiler_version', 'v0.8.28+commit.7893614a');
      form.append('contract_name', contract.name);
      form.append('license_type', 'mit');
      form.append('autodetect_constructor_args', 'true');
      form.append('files[0]', new Blob([JSON.stringify(contract.standardInput)], { type: 'application/json' }), 'standard-input.json');
      try {
        const r = await fetch(`${explorer}/api/v2/smart-contracts/${address}/verification/via/standard-input`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
        log(`   ${name}: sent to the explorer (HTTP ${r.status})`);
      } catch (e) { log(`   ${name}: explorer not reached (${e.cause?.code || e.message}), trying again`); }
      for (let i = 0; i < 4; i++) { await sleep(3000); if ((await status(address))?.is_verified) return [name, address, true]; }
    }
    return [name, address, false];
  }));
  for (const [name, address, ok] of results) log(`   ${name}: ${ok ? 'VERIFIED' : 'NOT verified yet'} ${explorer}/address/${address}?tab=contract`);
  return results.every((r) => r[2]);
}

// ---------------------------------------------------------------- command line

export const freshState = (extra) => ({ network: 'arc-testnet', chainId: CHAIN_ID, ...extra, txs: {}, markets: {}, vault: [], done: {} });

async function main(args) {
  const known = ['--make-wallets', '--send', '--verify', '--post', '--evidence'];
  const unknown = args.filter((a) => a.startsWith('--') && !known.includes(a));
  if (unknown.length) throw new Stop(`Unknown option ${unknown.join(' ')}`);
  const has = (n) => args.includes(n);
  const opt = (n) => args[args.indexOf(n) + 1];
  const walletFile = path.join(ROOT, 'wallets', 'events-testnet.json');
  const stateFile = path.join(ROOT, 'deployments', 'arc-testnet-events.json');
  if (has('--make-wallets')) {
    const made = makeWallets(walletFile);
    console.log(`Made four TEST wallets. Their keys are only in ${walletFile} (ignored by git; never share it).`);
    for (const [role, address] of Object.entries(made)) console.log(`  ${role.padEnd(9)}${address}`);
    return;
  }
  const net = NETWORKS.testnet;
  const chain = arcChain(net, net.rpc);
  const pub = createPublicClient({ chain, transport: http(net.rpc, { retryCount: 8, retryDelay: 700, timeout: 20_000 }) });
  const accounts = loadWallets(walletFile);
  const built = compileEvents();
  const usdc = '0x3600000000000000000000000000000000000000';

  if (has('--verify')) {
    if (!fs.existsSync(stateFile)) throw new Stop('Nothing is deployed yet.');
    if (!(await verify(JSON.parse(fs.readFileSync(stateFile, 'utf8')), built, net.explorer))) process.exitCode = 1;
    return;
  }
  if (has('--send') && !fs.existsSync(stateFile)) {
    if ((await pub.getChainId()) !== CHAIN_ID) throw new Stop(`REFUSED: not Arc testnet (${CHAIN_ID}).`);
    const src = sourceCommit();
    if (!src.clean || src.branch !== 'real-world') throw new Stop('Commit the contracts and scripts on real-world first, so the deploy commit id is true.');
    // the empty record is written only together with the first transaction
    const initial = freshState({
      deployCommit: src.commit, usdc, owner: accounts.owner.address, resolver: accounts.resolver.address, players: [accounts.player1.address, accounts.player2.address],
      startedAt: new Date().toISOString(),
    });
    await createRun({ pub, chain, accounts, usdc, stateFile, built, initial }).send();
    return;
  }
  const run = createRun({ pub, chain, accounts, usdc, stateFile, built });
  if (has('--post')) await run.post(opt('--post'), yesNo(args[args.indexOf('--post') + 2]), has('--evidence') ? opt('--evidence') : '', has('--send'));
  else if (has('--send')) await run.send();
  else await run.dryRun();
}

function yesNo(word) {
  if (word !== 'yes' && word !== 'no') throw new Stop('Say yes or no after the market key.');
  return word === 'yes';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e instanceof Stop ? `\nSTOP: ${e.message}` : `\nERROR: ${e.shortMessage || e.message}`);
    process.exitCode = 1;
  });
}
