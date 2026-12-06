// Matchup round runner for Arc MAINNET (chain 5042, real USDC for gas).
//
//   node runner/run-mainnet.mjs --once                                      Look at the chain once, print what it WOULD do, send nothing.
//   node runner/run-mainnet.mjs                                             Same, but keeps going every few seconds (still sends nothing).
//   node runner/run-mainnet.mjs --i-understand-this-spends-real-usdc        LIVE: really sends transactions (price pushes and settles).
//   node runner/run-mainnet.mjs --i-understand-this-spends-real-usdc --once One live pass, then stop.
//
// It works like runner/run.mjs, with these differences:
//   - it reads MAINNET_ARENA_ADDRESS and MAINNET_RUNNER_PRIVATE_KEY from .env (nothing else: see RUNNER_ENV_NAMES in mainnet.mjs)
//   - it only pushes prices and settles: the mainnet house agents have no wallets, so no agent call moves money
//   - the four agents make GUIDE CALLS on every open round whether or not anyone plays (runner/guide.mjs): no money, nothing on chain.
//     Live (with the flag) it asks Gemini (one request per AI agent every 5 minutes), saves the calls where the site reads them and scores
//     them when rounds end. Without the flag it only logs what it WOULD ask.
//   - a round with no calls gets no price push and no settle; a round with calls on one side only gets no price push but is settled right after it ends (the contract refunds it at once, so its callers can claim); a round with calls on both sides gets both
//   - every price is checked against Chainlink off chain before it is sent (the relay checks it again on chain)
// Without the flag the wallet client is never even created, so a dry run cannot send anything.
import fs from 'node:fs';
import path from 'node:path';
import { createPublicClient, createWalletClient, http, formatUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ROOT, NETWORKS, arcChain } from '../scripts/lib.mjs';
import { CFG } from './config.mjs';
import { planTick, tickDelay } from './plan.mjs';
import { retryAfterMs, wrongSettleIds, FINAL_WAIT_MS } from './retry.mjs';
import { makeReader } from './chain.mjs';
import { createCandles } from './candles.mjs';
import { createGuide, freshCandles } from './guide.mjs';
import { SEND_FLAG, MIN_RUNNER_BALANCE, readRunnerEnv, parseArgs, parseRunnerConfig, makeMainnetExecutor, describe, chainProblem, preflight } from './mainnet.mjs';
import { createPusherWatch } from './pusherWatch.mjs';
import { holdsOwnerKey, OWNER_KEY_NAME } from './ownerKey.mjs';
import { notify } from './supervise.mjs';
import { createExchangePrices } from './exchangePrices.mjs';
import { createBitfinexBudget } from './bitfinexBudget.mjs';
import { createAlerter, createRefundWatch, createExchangeHealth, createChainlinkWatch, MESSAGES, GAS_LOW_WEI } from './alerts.mjs';

const stamp = () => new Date().toISOString().slice(11, 19);
const log = (msg) => console.log(`${stamp()}  ${msg}`);
const stop = (msg) => { console.error('STOP: ' + msg); process.exit(1); };

const { live: LIVE, once: ONCE, error: argError } = parseArgs(process.argv.slice(2));
if (argError) stop(argError);

const envFile = path.join(ROOT, '.env');
if (!fs.existsSync(envFile)) stop('No .env file. Copy .env.example to .env first.');
const envText = fs.readFileSync(envFile, 'utf8');
// The owner key must never sit next to a live runner (docs/RUNBOOK.md, section 1). A dry run on the PC, where the deploy scripts need it, only warns.
if (holdsOwnerKey(envText)) {
  if (LIVE) stop(`this .env holds ${OWNER_KEY_NAME}, the mainnet owner key. A live runner must not run next to it: make the server file with node scripts/make-server-env.mjs (docs/MAINNET_AGENTS.md, step 6).`);
  console.log('WARNING: this .env holds the mainnet owner key (fine on your PC for the deploy scripts; never on the server). The runner does not read it.');
}
const runnerEnv = readRunnerEnv(envText); // only the names the runner may hold (mainnet.mjs)

const cfg = parseRunnerConfig(runnerEnv);
if (cfg.problems.length) stop(cfg.problems.join('\n      '));

const net = NETWORKS.mainnet;
const rpc = cfg.rpc || net.rpc;
const chain = arcChain(net, rpc);
const account = privateKeyToAccount(cfg.key);
const pub = createPublicClient({ chain, transport: http(rpc) });
const wallet = LIVE ? createWalletClient({ account, chain, transport: http(rpc) }) : null; // no wallet client without the flag: a dry run cannot send

console.log(LIVE ? '*** LIVE MODE on Arc MAINNET: real transactions will be sent and they cost real USDC ***' : `--- DRY RUN on Arc mainnet: nothing will be sent (add ${SEND_FLAG} to send) ---`);
log(`runner wallet ${account.address}, arena ${cfg.arena}`);

const wrongChain = await chainProblem(pub).catch((e) => `cannot reach the RPC: ${String(e.shortMessage || e.message).slice(0, 200)}`);
if (wrongChain) stop(wrongChain);
const readSnapshot = makeReader({ pub, usdc: cfg.usdc, deployments: { arena: { arena: { address: cfg.arena } }, circle: { agents: [] } } });
const planCfg = { ...CFG, random: Math.random, matchedOnly: true, runnerOnly: true };

const candleSource = createCandles();
// ONE Bitfinex budget for the whole process: the price module and the guide both count their Bitfinex requests in it, and SOL/HYPE
// asks Bitfinex only within the room left (runner/bitfinexBudget.mjs), so it can never push the BTC, ETH and SOL markets into a block.
const bitfinexBudget = createBitfinexBudget();
const guide = createGuide({ env: runnerEnv, live: LIVE, log, getCandles: (coin) => freshCandles(candleSource, coin), bitfinexBudget });
let execute;
let checked = false;
// Any PusherChanged on a relay, or a relay whose pusher is no longer this runner: phone alert + log (dry run too: it only reads).
const alertPhone = (title, message) => notify(runnerEnv.NTFY_TOPIC, title, message);
const pusherWatch = createPusherWatch({ pub, runner: account.address, arena: cfg.arena, log, alert: alertPhone, stateFile: path.join(ROOT, 'data', 'pusher-watch-mainnet.json') });
if (!runnerEnv.NTFY_TOPIC) log('WARNING: no NTFY_TOPIC in .env, so a change of pusher on a relay is only written to this log');
// The problem alerts (runner/alerts.mjs): refunds in a row, a failing exchange, an old Chainlink feed, low gas. Rate limited, and the
// limits are saved in data/alerts-mainnet.json so a restart does not send them again.
const alerter = createAlerter({ send: alertPhone, log, stateFile: path.join(ROOT, 'data', 'alerts-mainnet.json') });
const exchangeHealth = createExchangeHealth();
const refundWatch = createRefundWatch();
const chainlinkWatch = createChainlinkWatch({ read: (address, abi, functionName) => pub.readContract({ address, abi, functionName }), log });
async function checkAlerts(snap, balance) {
  for (const x of refundWatch(snap.markets, snap.now, CFG.settleWindow)) await alerter('refunds', `market ${x.marketId}`, MESSAGES.refunds(x));
  for (const x of exchangeHealth.failing()) await alerter('exchange', x.exchange, MESSAGES.exchange(x));
  for (const x of await chainlinkWatch(snap.markets.map((m) => m.feed.address), snap.now)) await alerter('chainlink', x.feed, MESSAGES.chainlink(x));
  if (balance < GAS_LOW_WEI) await alerter('gas', 'runner', MESSAGES.gas(balance));
}
const failedUntil = new Map(); // action text -> time before which we do not retry it
const failures = new Map();    // action text -> how many times in a row it has failed (a settle waits longer each time)
const inflight = new Set();    // action texts being executed right now

async function tick() {
  const snap = await readSnapshot();
  const { art } = snap; // the contracts' ABIs, compiled once by the reader
  execute ||= makeMainnetExecutor({ prices: createExchangePrices({ onExchangeResult: exchangeHealth.record, bitfinexBudget }), live: LIVE, pub, wallet, arena: cfg.arena, arenaAbi: art.arena.abi, relayAbi: art.relay.abi, guardAbi: art.feed.abi, explorer: chain.blockExplorers.default.url, chainId: chain.id });
  if (!checked) { // once, with the first look at the markets: is this the right chain, arena and pusher?
    const feeds = [...new Set(snap.markets.map((m) => m.feed.address))];
    const problems = await preflight({ pub, arena: cfg.arena, arenaAbi: art.arena.abi, relayAbi: art.relay.abi, runner: account.address, feeds });
    if (problems.length) {
      // say WHY on the phone too: the supervisor's own alert only says the runner stopped (P2-06)
      await alertPhone('Matchup MAINNET runner cannot start', problems.join(' ').slice(0, 900));
      stop(problems.join('\n      '));
    }
    checked = true;
    log(`checked: Arc mainnet, ${snap.markets.length} markets, ${feeds.length} relay feeds, the runner is the pusher of each`);
  }
  try { // at most once a minute; never stops the runner
    const names = Object.fromEntries(snap.markets.map((m) => [m.feed.address, `${m.name.split(' ')[0]} relay`]));
    await pusherWatch(snap.markets.map((m) => m.feed.address), names);
  } catch (e) { log(`pusher watch problem: ${String(e.message).slice(0, 120)}`); }
  try { guide.tick(snap); } catch (e) { log(`GUIDE problem (the guide calls never stop the runner): ${String(e.message).slice(0, 120)}`); } // starts its work in the background and returns at once
  const balance = await pub.getBalance({ address: account.address });
  if (balance < MIN_RUNNER_BALANCE) {
    const msg = `the runner wallet holds ${formatUnits(balance, 18)} USDC, below the ${formatUnits(MIN_RUNNER_BALANCE, 18)} it needs for gas`;
    if (LIVE) { const e = new Error(msg + '; stopping until it is topped up'); e.fatal = true; throw e; }
    log(`WARNING: ${msg}`);
  }
  try { await checkAlerts(snap, balance); } catch (e) { log(`alerts problem (the alerts never stop the runner): ${String(e.message).slice(0, 120)}`); }
  snap.agents = [];
  const { actions } = planTick(snap, planCfg);
  for (const a of actions) {
    const text = describe(a);
    if ((failedUntil.get(text) || 0) > Date.now() || inflight.has(text)) continue;
    inflight.add(text);
    try {
      const res = await execute(a);
      failures.delete(text);
      log(`${LIVE ? 'DONE' : 'WOULD'}: ${text}${res.note ? '\n         ' + res.note : ''}${res.tx ? '\n         tx ' + res.tx : ''}`);
    } catch (e) {
      // do not hammer a failing action: a price push is retried after 5 s (the start price waits for the first trade after the lock),
      // a settle after 15 s, then longer each time up to 4 minutes (retry.mjs), anything else after 5 minutes
      const n = (failures.get(text) || 0) + 1;
      failures.set(text, n);
      failedUntil.set(text, Date.now() + (e.final ? FINAL_WAIT_MS : retryAfterMs(a.type, n)));
      if (a.type === 'settle' && a.feed && wrongSettleIds(e)) { readSnapshot.forgetFeed?.(a.feed); log(`settle refused for a wrong price id: ${a.marketName}'s feed history will be read again from scratch`); }
      const why = String(e.shortMessage || e.message).slice(0, 300);
      log(`${/will try again/.test(why) ? 'WAITING' : LIVE ? 'FAILED' : 'WOULD FAIL'}: ${text}\n         ${why}`);
    } finally {
      inflight.delete(text);
    }
  }
  return Math.min(tickDelay(snap, planCfg), guide.nextWake());
}

do {
  let delay = CFG.tickSeconds;
  const began = Date.now();
  try { delay = await tick(); const took = (Date.now() - began) / 1000; if (took > 4) log(`slow pass: ${took.toFixed(1)} s (reading the chain and sending prices and settles)`); } catch (e) {
    log(`${e.fatal ? 'STOPPING' : 'tick error'}: ${String(e.shortMessage || e.message).slice(0, 300)}`);
    if (e.fatal) process.exit(1);
  }
  if (!ONCE) await new Promise((r) => setTimeout(r, delay * 1000));
} while (!ONCE);
