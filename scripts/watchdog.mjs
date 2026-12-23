// The WATCHDOG: looks at the mainnet contracts from outside our server and alerts the owner's phone. ARC MAINNET, READ ONLY.
//
//   node scripts/watchdog.mjs             one check; prints what it found, sends NOTHING to the phone (no topic set)
//   WATCHDOG_NTFY_TOPIC=... node scripts/watchdog.mjs     the same, and sends the alerts
//   node scripts/watchdog.mjs --test      sends one test alert and stops
//
// GitHub runs it on a schedule (.github/workflows/watchdog.yml), so it still works when our server is down or in someone else's
// hands. It has no wallet key and cannot send a transaction. It never reads .env.
//
// What it alerts on:
//   1. the owner of the arena or of any relay is not the expected one, or a new owner has been proposed (two-step handover)
//   2. the price sender (pusher) of any relay is not our runner
//   3. a market was created or paused, or fees were withdrawn
//   4. a pushed price is far from BOTH Chainlink and a second exchange
//   5. the runner wallet is low
//   6. a round has calls on both sides and the runner is quiet: no price arrived, or nobody settled it
//   7. the watchdog itself cannot read the chain
// 1, 2 and 3 are checked two ways: by reading the contracts now, and by reading the events since the last run (so a change that was
// quickly changed back is seen too).
//
// Settings (all optional, all from the environment):
//   WATCHDOG_NTFY_TOPIC   the ntfy.sh topic (a GitHub secret). WATCHDOG_NTFY_TOKEN: an ntfy access token, if you have an account
//   EXPECTED_OWNER, EXPECTED_PUSHER   after a planned change, the new address (GitHub repository VARIABLES, so they can be changed
//                         from a phone). Until then: the ones in deployments/arc-mainnet.json
//   WATCHDOG_STATE        the file that remembers the last block read and when each alert was sent (default data/watchdog-state.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPublicClient, getAddress, http, isAddress, parseAbi, parseAbiItem } from 'viem';
import { WATCHED_EVENTS } from '../runner/pusherWatch.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CHAIN_ID = 5042;
export const RPC = 'https://rpc.mainnet.arc.io';
const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const ZERO = '0x0000000000000000000000000000000000000000';

export const FEES_WITHDRAWN = parseAbiItem('event FeesWithdrawn(address indexed to, uint256 amount)');
export const PRICE_RELAYED = parseAbiItem('event PriceRelayed(uint80 indexed roundId, int256 answer, int256 guardAnswer, uint256 updatedAt)');
const ABI = parseAbi([
  'function owner() view returns (address)',
  'function pendingOwner() view returns (address)',
  'function pusher() view returns (address)',
  'function marketCount() view returns (uint256)',
  'function markets(uint256) view returns (address feedA, address feedB, uint32 roundLength, uint32 startOffset, uint128 minStake, bool paused)',
  'function rounds(uint256, uint256) view returns (uint128 upTotal, uint128 downTotal, uint80 startRoundId, uint80 endRoundId, int256 startPrice, int256 endPrice, uint8 state)',
]);

export const LOG_RANGE = 4_000n;            // the public RPC refuses more than about 5,000 blocks at once
export const LOOK_BACK_BLOCKS = 16_000n;    // about 2.2 hours (0.5 s a block): the longest round and its settle, with room
export const MAX_CATCH_UP_BLOCKS = 400_000n; // about 2.3 days, if GitHub did not run us for a while
export const LOW_GAS_WEI = 1_000_000_000_000_000_000n; // 1 USDC
export const REPEAT_MS = 6 * 3600_000;      // a problem that lasts is repeated every 6 hours
export const LATE_SETTLE_SEC = 300;         // the runner settles within a minute or two
export const LOOK_BACK_SEC = 3600;          // after this an unsettled round simply refunds (SETTLE_WINDOW)
/** How far (in basis points, 100 = 1%) a pushed price may be from Chainlink, and from the second exchange's range, before it counts
 *  as far. Well inside what each relay accepts (100 to 250), because a price outside that is refused by the contract anyway. */
export const FAR_BPS = { btc: 40, eth: 50, sol: 70, ethbtc: 60, solhype: 100 };

/** What to watch, from the deployment record. */
export function plan(deployment, env = {}) {
  const expected = (name, fallback) => {
    const v = (env[name] ?? '').trim();
    if (v && !isAddress(v, { strict: false })) throw new Error(`${name} is not an address`);
    return getAddress((v || fallback).toLowerCase());
  };
  const feeds = Object.entries({ ...deployment.feeds, ...(deployment.ratio?.feeds ?? {}) }).map(([coin, f]) => ({ coin, address: getAddress(f.address) }));
  return {
    arena: getAddress(deployment.arena.address),
    owner: expected('EXPECTED_OWNER', deployment.owner),
    pusher: expected('EXPECTED_PUSHER', deployment.pusher),
    feeds,
    markets: deployment.markets.map((m) => ({ id: m.id, name: m.name, round: m.round, offset: m.offset, feed: getAddress(m.feed) })),
  };
}

const NOT_YOU = 'If this was not you, open docs/EMERGENCY.md now.';
const nameOf = (p, address) => {
  const a = getAddress(address);
  return a === p.arena ? 'the arena' : `the ${p.feeds.find((f) => f.address === a)?.coin.toUpperCase() ?? ''} relay`;
};

/** Checks 1, 2, 3 and 5 on what the contracts say now. now = { owners: {address: {owner, pending}}, pushers, marketCount, paused, gas }. Pure. */
export function checkNow(p, now) {
  const out = [];
  for (const [address, o] of Object.entries(now.owners)) {
    if (o.owner !== p.owner) out.push({ key: `owner:${address}:${o.owner}`, urgent: true, title: 'Matchup: OWNER CHANGED', message: `The owner of ${nameOf(p, address)} is now ${o.owner}, expected ${p.owner}. ${NOT_YOU}` });
    if (o.pending !== ZERO) out.push({ key: `pending:${address}:${o.pending}`, urgent: true, title: 'Matchup: owner is ABOUT TO CHANGE', message: `${o.pending} has been proposed as the new owner of ${nameOf(p, address)} and can accept at any moment. ${NOT_YOU}` });
  }
  for (const [address, pusher] of Object.entries(now.pushers)) {
    if (pusher !== p.pusher) out.push({ key: `pusher:${address}:${pusher}`, urgent: true, title: 'Matchup: PRICE SENDER CHANGED', message: `${pusher} now sends the prices for ${nameOf(p, address)}, expected our runner ${p.pusher}. It can decide results from the next round. ${NOT_YOU}` });
  }
  if (now.marketCount > p.markets.length) out.push({ key: `markets:${now.marketCount}`, urgent: true, title: 'Matchup: market created', message: `The arena has ${now.marketCount} markets, our record has ${p.markets.length}. ${NOT_YOU}` });
  for (const id of now.paused) out.push({ key: `paused:${id}`, title: 'Matchup: a market is paused', message: `Market ${id} (${p.markets.find((m) => m.id === id)?.name ?? 'new'}) is paused: no new calls. ${NOT_YOU}` });
  if (now.gas < LOW_GAS_WEI) out.push({ key: 'gas', title: 'Matchup: runner gas is low', message: `The runner wallet holds ${(Number(now.gas) / 1e18).toFixed(3)} USDC. Top it up; under 0.10 it stops and rounds refund.` });
  return out;
}

/** The alert for one event since the last run, or null (a change back to what we expect is still an alert). Pure. */
export function eventAlert(p, log) {
  const a = log.args ?? {};
  const where = `Block ${log.blockNumber}, transaction ${log.transactionHash}.`;
  const what = {
    PusherChanged: () => [true, 'Matchup: PRICE SENDER CHANGED', `The price sender of ${nameOf(p, log.address)} went from ${a.oldPusher} to ${a.newPusher}.`],
    OwnershipTransferStarted: () => [true, 'Matchup: owner is ABOUT TO CHANGE', `${a.newOwner} was proposed as the new owner of ${nameOf(p, log.address)}.`],
    OwnershipTransferred: () => [true, 'Matchup: OWNER CHANGED', `The owner of ${nameOf(p, log.address)} went from ${a.previousOwner} to ${a.newOwner}.`],
    MarketCreated: () => [true, 'Matchup: market created', `New market ${a.marketId} "${String(a.name).slice(0, 40)}".`],
    MarketPausedChanged: () => [false, a.paused ? 'Matchup: market paused' : 'Matchup: market opened again', `Market ${a.marketId}.`],
    FeesWithdrawn: () => [true, 'Matchup: fees withdrawn', `${(Number(a.amount) / 1e6).toFixed(2)} USDC of fees went to ${a.to}.`],
  }[log.eventName];
  if (!what) return null;
  const [urgent, title, text] = what();
  return { key: `event:${log.transactionHash}:${log.logIndex}`, once: true, urgent, title, message: `${text} ${where} ${NOT_YOU}` };
}

/** How far x is outside [low, high], in basis points (0 inside). Pure. */
export const outsideBps = (x, low, high) => (x < low ? ((low - x) / low) * 1e4 : x > high ? ((x - high) / high) * 1e4 : 0);

/**
 * Check 4 for one push. `range` is the second exchange's lowest and highest price around the push, or null when no exchange
 * answered. Far from Chainlink only: Chainlink may simply be behind, so that is not an alert. Far from Chainlink with no second
 * exchange to ask: alert, and say so. Pure.
 */
export function priceAlert(p, push, range) {
  const limit = FAR_BPS[push.coin] ?? 60;
  const link = outsideBps(push.answer, push.guard, push.guard);
  if (link <= limit) return null;
  const other = range ? outsideBps(push.answer, range.low, range.high) : null;
  if (other !== null && other <= limit) return null;
  const second = range ? `and ${(other / 100).toFixed(2)}% outside the prices on ${range.exchange} (${range.low} to ${range.high})` : '(no second exchange answered, so this could not be compared twice)';
  return {
    key: `price:${push.tx}:${push.logIndex}`, once: true, urgent: true, title: 'Matchup: a pushed price looks WRONG',
    message: `${push.coin.toUpperCase()} was pushed at ${push.answer}: ${(link / 100).toFixed(2)}% from Chainlink (${push.guard}) ${second}. Transaction ${push.tx}. The runner key may be in someone else's hands: docs/EMERGENCY.md.`,
  };
}

/** The rounds to look at now: every round that has locked and ended less than LOOK_BACK_SEC ago (or is still running). Pure. */
export function roundsToCheck(markets, nowSec) {
  const out = [];
  for (const m of markets) {
    const last = Math.floor((nowSec - m.offset) / m.round); // the newest round that has locked
    for (let k = last; k >= 0; k--) {
      const lock = m.offset + k * m.round;
      if (lock + m.round < nowSec - LOOK_BACK_SEC) break;
      out.push({ market: m, round: k, lock, end: lock + m.round });
    }
  }
  return out;
}

/** When a start price should have landed at the latest: the runner tries until 25% of the round, or about 2 minutes if longer. Pure. */
export const startDeadline = (r) => r.lock + Math.max(180, Math.ceil(r.market.round * 0.25) + 60);

/** Check 6. `r` has up, down, state (0 = not settled); pushTimes = when prices landed on this market's relay (seconds). Pure. */
export function quietAlert(r, pushTimes, nowSec) {
  if (!(r.up > 0n && r.down > 0n)) return null; // calls on one side only: no price is needed, it refunds by design
  const name = `${r.market.name}, round ${r.round}`;
  const key = `quiet:${r.market.id}:${r.round}`;
  if (nowSec > startDeadline(r) && !pushTimes.some((t) => t >= r.lock && t <= r.end)) {
    return { key, once: true, group: 'quiet', title: 'Matchup: the runner is QUIET', message: `${name} has calls on both sides and no price has arrived since it locked. The runner may be down (or there were too few trades). If nothing arrives the round refunds; no money is lost. Check the server: docs/RUNBOOK.md, section 3.` };
  }
  if (r.state === 0 && nowSec > r.end + LATE_SETTLE_SEC) {
    return { key, once: true, group: 'quiet', title: 'Matchup: a round is not settled', message: `${name} ended ${Math.round((nowSec - r.end) / 60)} minutes ago with calls on both sides and nobody has settled it. The runner may be down. One hour after the end it becomes a refund.` };
  }
  return null;
}

// ---------------------------------------------------------------- the second exchange

// The runner's own source is Bitfinex, so it is not asked here. One-minute candles (lowest and highest price) around the push,
// from the first exchange that answers, one after another.
const PAIR = { btc: 'BTC', eth: 'ETH', sol: 'SOL', hype: 'HYPE' };
const KRAKEN = { BTC: 'XBTUSD', ETH: 'ETHUSD', SOL: 'SOLUSD', HYPE: 'HYPEUSD' };
export const CANDLE_SOURCES = {
  Coinbase: {
    url: (c, from, to) => `https://api.exchange.coinbase.com/products/${c}-USD/candles?granularity=60&start=${new Date(from * 1000).toISOString()}&end=${new Date(to * 1000).toISOString()}`,
    rows: (b) => (Array.isArray(b) ? b.map((c) => ({ t: c[0], low: Number(c[1]), high: Number(c[2]) })) : []),
  },
  Kraken: {
    url: (c, from) => `https://api.kraken.com/0/public/OHLC?pair=${KRAKEN[c]}&interval=1&since=${from - 60}`,
    rows: (b) => {
      const k = Object.keys(b?.result ?? {}).find((n) => n !== 'last');
      return k ? b.result[k].map((c) => ({ t: c[0], low: Number(c[3]), high: Number(c[2]) })) : [];
    },
  },
  Gemini: {
    url: (c) => `https://api.gemini.com/v2/candles/${c.toLowerCase()}usd/1m`,
    rows: (b) => (Array.isArray(b) ? b.map((c) => ({ t: Math.floor(c[0] / 1000), low: Number(c[3]), high: Number(c[2]) })) : []),
  },
};

/** { low, high, exchange } of one coin from 6 minutes before the push to 1 minute after, or null. Never throws. */
export async function coinRange(coin, atSec, getJson) {
  const from = atSec - 360, to = atSec + 60;
  for (const [exchange, s] of Object.entries(CANDLE_SOURCES)) {
    try {
      const rows = s.rows(await getJson(s.url(PAIR[coin], from, to))).filter((r) => r.t >= from - 60 && r.t <= to && r.low > 0 && r.high >= r.low);
      if (rows.length) return { low: Math.min(...rows.map((r) => r.low)), high: Math.max(...rows.map((r) => r.high)), exchange };
    } catch { /* ask the next one */ }
  }
  return null;
}
const LEGS = { ethbtc: ['eth', 'btc'], solhype: ['sol', 'hype'] };
/** The same for a relay: a coin, or one coin divided by another (the widest range the two allow). */
export async function relayRange(coin, atSec, getJson) {
  if (!LEGS[coin]) return coinRange(coin, atSec, getJson);
  const [a, b] = [await coinRange(LEGS[coin][0], atSec, getJson), await coinRange(LEGS[coin][1], atSec, getJson)];
  return a && b ? { low: a.low / b.high, high: a.high / b.low, exchange: a.exchange === b.exchange ? a.exchange : `${a.exchange} and ${b.exchange}` } : null;
}

// ---------------------------------------------------------------- memory between runs

export const emptyState = () => ({ nextBlock: null, sent: {}, failingSince: null, lastHello: 0 });
export function loadState(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...emptyState(), ...s, sent: s.sent && typeof s.sent === 'object' ? s.sent : {} };
  } catch { return emptyState(); }
}
export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(state)}\n`);
}

/** Which alerts to send now: a one-time alert once, a lasting one every REPEAT_MS, and of a group ("quiet") one every REPEAT_MS / 6. Pure. */
export function due(alerts, sent, nowMs) {
  const out = [], groups = new Set();
  for (const a of alerts) {
    if (sent[a.key] !== undefined && (a.once || nowMs - sent[a.key] < REPEAT_MS)) continue;
    if (a.group && (groups.has(a.group) || nowMs - (sent[`group:${a.group}`] ?? -Infinity) < REPEAT_MS / 6)) continue;
    if (a.group) groups.add(a.group);
    out.push(a);
  }
  return out;
}

// ---------------------------------------------------------------- one run

/** Reads everything. `pub` is a viem public client. Throws when the chain cannot be read. */
export async function readChain(p, pub, state) {
  if ((await pub.getChainId()) !== CHAIN_ID) throw new Error('wrong chain');
  const block = await pub.getBlock();
  const nowSec = Number(block.timestamp);
  const latest = block.number;
  const multi = async (contracts) => {
    const out = [];
    for (let i = 0; i < contracts.length; i += 100) out.push(...(await pub.multicall({ contracts: contracts.slice(i, i + 100).map((c) => ({ abi: ABI, ...c })), allowFailure: false, multicallAddress: MULTICALL3, blockNumber: latest })));
    return out;
  };

  const owned = [p.arena, ...p.feeds.map((f) => f.address)];
  const checks = roundsToCheck(p.markets, nowSec);
  const [heads, roundRows, gas] = await Promise.all([
    multi([
      ...owned.flatMap((address) => [{ address, functionName: 'owner' }, { address, functionName: 'pendingOwner' }]),
      ...p.feeds.map((f) => ({ address: f.address, functionName: 'pusher' })),
      { address: p.arena, functionName: 'marketCount' },
    ]),
    multi(checks.map((r) => ({ address: p.arena, functionName: 'rounds', args: [BigInt(r.market.id), BigInt(r.round)] }))),
    pub.getBalance({ address: p.pusher, blockNumber: latest }),
  ]);
  const owners = {}, pushers = {};
  owned.forEach((a, i) => { owners[a] = { owner: getAddress(heads[2 * i]), pending: getAddress(heads[2 * i + 1]) }; });
  p.feeds.forEach((f, i) => { pushers[f.address] = getAddress(heads[2 * owned.length + i]); });
  const marketCount = Number(heads.at(-1));
  const marketRows = await multi(Array.from({ length: Math.min(marketCount, 200) }, (_, i) => ({ address: p.arena, functionName: 'markets', args: [BigInt(i)] })));
  const paused = marketRows.flatMap((m, i) => (m[5] ? [i] : []));

  // events: from where the last run stopped, and always at least the look-back (the rounds check needs the recent pushes)
  const next = state.nextBlock === null ? latest - LOOK_BACK_BLOCKS : BigInt(state.nextBlock);
  const oldest = latest - MAX_CATCH_UP_BLOCKS;
  const skipped = next < oldest ? oldest - next : 0n;
  const newFrom = next < oldest ? oldest : next;
  const logs = [];
  for (let from = newFrom < latest - LOOK_BACK_BLOCKS ? newFrom : latest - LOOK_BACK_BLOCKS; from <= latest; from += LOG_RANGE) {
    const to = from + LOG_RANGE - 1n < latest ? from + LOG_RANGE - 1n : latest;
    logs.push(...(await pub.getLogs({ address: owned, events: [...WATCHED_EVENTS, FEES_WITHDRAWN, PRICE_RELAYED], fromBlock: from, toBlock: to })));
  }
  return {
    nowSec, latest, skipped,
    now: { owners, pushers, marketCount, paused, gas },
    rounds: checks.map((r, i) => ({ ...r, up: roundRows[i][0], down: roundRows[i][1], state: Number(roundRows[i][6]) })),
    newLogs: logs.filter((l) => l.blockNumber >= newFrom),
    pushes: logs.filter((l) => l.eventName === 'PriceRelayed').map((l) => {
      const f = p.feeds.find((x) => x.address === getAddress(l.address));
      const d = LEGS[f.coin] ? 1e18 : 1e8;
      return { coin: f.coin, feed: f.address, answer: Number(l.args.answer) / d, guard: Number(l.args.guardAnswer) / d, at: Number(l.args.updatedAt), tx: l.transactionHash, logIndex: l.logIndex, isNew: l.blockNumber >= newFrom };
    }),
  };
}

/**
 * One check. Returns { alerts (all found), sent, unsent, state, blind }. deps: pub, getJson(url), send(alert) -> bool, log, nowMs.
 * An alert that could not be sent is not remembered, and its block is read again next time, so it is tried again.
 */
export async function run({ p, state, pub, getJson, send, log = () => {}, nowMs = Date.now() }) {
  const next = { ...state, sent: { ...state.sent } };
  let alerts = [], read = null;
  try {
    read = await readChain(p, pub, state);
    next.failingSince = null;
    log(`block ${read.latest}: ${p.feeds.length} relays, ${read.now.marketCount} markets, ${read.pushes.filter((x) => x.isNew).length} new prices, runner gas ${(Number(read.now.gas) / 1e18).toFixed(3)} USDC, rounds with calls on both sides: ${read.rounds.filter((r) => r.up > 0n && r.down > 0n).length} of ${read.rounds.length}`);
    alerts.push(...checkNow(p, read.now), ...read.newLogs.map((l) => eventAlert(p, l)).filter(Boolean));
    for (const push of read.pushes.filter((x) => x.isNew)) {
      if (!priceAlert(p, push, null)) continue; // near Chainlink: no need to ask an exchange
      const a = priceAlert(p, push, await relayRange(push.coin, push.at, getJson));
      if (a) alerts.push(a);
    }
    for (const r of read.rounds) {
      const a = quietAlert(r, read.pushes.filter((x) => x.feed === r.market.feed).map((x) => x.at), read.nowSec);
      if (a) alerts.push(a);
    }
    if (read.skipped > 0n) alerts.push({ key: `gap:${read.latest}`, once: true, title: 'Matchup: the watchdog missed some time', message: `It did not run for a while and skipped ${read.skipped} blocks of events. What the contracts say now was checked as usual.` });
  } catch (e) {
    next.failingSince ??= nowMs;
    log(`could not read the chain: ${String(e.shortMessage || e.message).slice(0, 160)}`);
    alerts = [{ key: 'blind', title: 'Matchup: the watchdog cannot read Arc', message: `Since ${new Date(next.failingSince).toISOString().slice(0, 16).replace('T', ' ')} UTC. Until it can, changes of owner or price sender would not be noticed. Check https://explorer.arc.io by hand.` }];
    if (nowMs - next.failingSince < 15 * 60_000) alerts = []; // one failed run is common: say it when the next one fails too
  }

  const sent = [], unsent = [];
  for (const a of due(alerts, next.sent, nowMs)) {
    log(`ALERT: ${a.title}: ${a.message}`);
    if (await send(a)) {
      sent.push(a);
      next.sent[a.key] = nowMs;
      if (a.group) next.sent[`group:${a.group}`] = nowMs;
    } else unsent.push(a);
  }
  if (read && unsent.length === 0) next.nextBlock = String(read.latest + 1n);
  if (read) next.lastRun = nowMs;
  // forget lasting problems that are over (so they alert at once if they come back), and one-time ones after 3 days
  const live = new Set(alerts.map((a) => a.key));
  if (read) for (const [k, t] of Object.entries(next.sent)) if (/^(event|price|quiet|gap|group):/.test(k) ? nowMs - t > 3 * 86_400_000 : !live.has(k)) delete next.sent[k];
  return { alerts, sent, unsent, state: next, blind: !read };
}

/** Sends one alert through ntfy.sh, up to 3 tries. Never throws and never logs the topic. */
export function ntfySender({ topic, token = '', fetchFn = fetch, log = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  return async (a) => {
    for (let i = 0; i < 3; i++) {
      if (i) await wait(3000 * i);
      try {
        const res = await fetchFn(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
          method: 'POST', body: a.message,
          headers: { Title: a.title, Priority: a.urgent ? 'urgent' : a.quiet ? 'low' : 'high', Tags: a.quiet ? 'white_check_mark' : 'rotating_light', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return true;
        log(`ntfy answered ${res.status}`);
      } catch (e) { log(`ntfy did not answer (${e.name})`); }
    }
    return false;
  };
}

async function main() {
  const env = process.env;
  const log = (line) => console.log(line);
  const topic = (env.WATCHDOG_NTFY_TOPIC ?? '').trim();
  const send = topic ? ntfySender({ topic, token: (env.WATCHDOG_NTFY_TOKEN ?? '').trim(), log }) : async () => true;
  if (!topic) log('no WATCHDOG_NTFY_TOPIC: alerts are only printed here');
  if (process.argv.includes('--test')) {
    const ok = topic && (await send({ title: 'Matchup: watchdog test', message: 'The watchdog can reach this phone. Nothing is wrong.' }));
    log(ok ? 'test alert sent' : 'the test alert was NOT sent');
    process.exitCode = ok ? 0 : 1;
    return;
  }
  if (env.GITHUB_ACTIONS && !topic) { log('STOP: the secret WATCHDOG_NTFY_TOPIC is not set in GitHub'); process.exitCode = 1; return; }

  const file = env.WATCHDOG_STATE || path.join(ROOT, 'data', 'watchdog-state.json');
  const p = plan(JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'arc-mainnet.json'), 'utf8')), env);
  const pub = createPublicClient({ transport: http(RPC, { timeout: 20_000, retryCount: 3, retryDelay: 1000 }) });
  const getJson = async (url) => {
    const res = await fetch(url, { headers: { 'user-agent': 'price-check/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const state = loadState(file);
  const r = await run({ p, state, pub, getJson, send, log });
  // once a week a quiet "still here", so silence can be trusted
  if (topic && !r.blind && Date.now() - r.state.lastHello > 7 * 86_400_000) {
    if (await send({ quiet: true, title: 'Matchup: watchdog is awake', message: 'Weekly note: the watchdog is running. If this stops coming, GitHub has stopped it.' })) r.state.lastHello = Date.now();
  }
  if (topic) saveState(file, r.state); // a run without a topic must not swallow alerts for the real one
  log(r.alerts.length ? `${r.alerts.length} problem(s) found, ${r.sent.length} alert(s) ${topic ? 'sent' : 'printed'}` : r.blind ? 'nothing could be checked' : 'all good');
  // a failed run makes GitHub send an email: the second way to hear about it
  if (r.unsent.length || r.blind) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
