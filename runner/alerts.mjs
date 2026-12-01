// Phone alerts for problems that cost players their rounds (SOL vs HYPE plan, step 10), sent with runner/supervise.mjs notify (ntfy).
//
//   refunds    3 rounds IN A ROW of one market had calls on BOTH sides and still refunded (no price, a refused price, never settled).
//              A one-sided round refunds by design and does not count, so today's quiet markets never trigger it.
//   exchange   an exchange the runner asks for prices has failed every request for 30 minutes (at least 2 failures, no success)
//   chainlink  a Chainlink feed behind one of the relays has not updated for 20 hours (its heartbeat is 24 h; the RatioGuard refuses
//              a leg after 25 h and the relays a guard after 26 h, so this is the warning before rounds start to refund)
//   gas        the runner wallet holds less than 1 USDC (it stops itself under 0.10)
//
// RATE LIMITS, so a problem that lasts never floods the phone: each (type, thing) is sent at most once per its gap, and each type at
// most `perTypeMax` times per `perTypeWindowMs`, whatever the things. The times are saved in a file, so a restart (or the supervisor's
// crash loop) does not send them again. A suppressed alert is still written to the log.
//
// Everything here only reads and only sends phone messages: no transaction, no price, nothing on chain.
import fs from 'node:fs';
import path from 'node:path';

import { lockTime } from './plan.mjs';

const HOUR = 3_600_000;
export const ALERT_RULES = {
  refunds: { title: 'Matchup: refunds in a row', gapMs: 6 * HOUR, perTypeMax: 3, perTypeWindowMs: 6 * HOUR },
  exchange: { title: 'Matchup: an exchange is failing', gapMs: 6 * HOUR, perTypeMax: 3, perTypeWindowMs: 6 * HOUR },
  chainlink: { title: 'Matchup: a Chainlink feed is old', gapMs: 6 * HOUR, perTypeMax: 3, perTypeWindowMs: 6 * HOUR },
  gas: { title: 'Matchup: runner gas is low', gapMs: 12 * HOUR, perTypeMax: 1, perTypeWindowMs: 12 * HOUR },
};
export const REFUNDS_IN_A_ROW = 3;
export const EXCHANGE_FAIL_MS = 30 * 60_000;
export const CHAINLINK_MAX_AGE_SEC = 20 * 3600;
export const CHAINLINK_CHECK_EVERY_MS = 10 * 60_000;
export const GAS_LOW_WEI = 10n ** 18n; // 1 USDC in the 18-decimal native view

/**
 * The rate-limited sender. send(title, message) delivers (never throws). alert(type, key, message) -> true when sent, false when
 * suppressed by a limit. State { last: { "type:key": ms }, sent: { type: [ms, ...] } } is kept in stateFile (null: memory only).
 */
export function createAlerter({ send, log = () => {}, now = () => Date.now(), stateFile = null, rules = ALERT_RULES }) {
  let st = { last: {}, sent: {} };
  try { if (stateFile && fs.existsSync(stateFile)) st = { last: {}, sent: {}, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch { /* a damaged file: start empty */ }
  const save = () => {
    if (!stateFile) return;
    try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(st)); } catch (e) { log(`alerts: could not save ${stateFile} (${String(e.message).slice(0, 80)})`); }
  };
  return async function alert(type, key, message) {
    const rule = rules[type];
    if (!rule) throw new Error(`unknown alert type ${type}`);
    const t = now();
    const id = `${type}:${key}`;
    const recent = (st.sent[type] ?? []).filter((ms) => t - ms < rule.perTypeWindowMs);
    if (t - (st.last[id] ?? -Infinity) < rule.gapMs || recent.length >= rule.perTypeMax) {
      log(`ALERT (not sent again yet, rate limit): ${rule.title}: ${message}`);
      return false;
    }
    st.last[id] = t;
    st.sent[type] = [...recent, t];
    save();
    log(`ALERT: ${rule.title}: ${message}`);
    await send(rule.title, message);
    return true;
  };
}

const FINAL = new Set(['SettledUp', 'SettledDown', 'Refunded']);

/**
 * Watches each market's rounds, in order, for REFUNDS_IN_A_ROW two-sided rounds that refunded. observe(markets, nowSec, settleWindow)
 * returns [{ marketId, name, rounds: [round, ...] }] for each market whose streak has just reached the count (once per streak).
 * A two-sided round counts as refunded when the contract says Refunded, or when it was never settled and its settle window is over
 * (the contract then refunds it at claim). A one-sided or empty round is skipped: it neither counts nor breaks a streak. A
 * two-sided round that is not final yet stops the walk until it is. Pure apart from its own memory.
 */
export function createRefundWatch({ inARow = REFUNDS_IN_A_ROW } = {}) {
  const mem = new Map(); // marketId -> { next: first round not looked at, streak: [rounds], alerted }
  return function observe(markets, nowSec, settleWindow) {
    const out = [];
    for (const m of markets) {
      const indexes = Object.keys(m.rounds ?? {}).map(Number).filter((j) => j < m.nextRound).sort((a, b) => a - b);
      if (!indexes.length) continue;
      const s = mem.get(m.id) ?? { next: indexes[0], streak: [], alerted: false };
      for (const j of indexes) {
        if (j < s.next) continue;
        const r = m.rounds[j];
        const twoSided = r && r.up > 0 && r.down > 0;
        if (!twoSided) { s.next = j + 1; continue; }
        const end = lockTime(m, j) + m.roundLength;
        const timedOut = r.state === 'Unsettled' && nowSec > end + settleWindow;
        if (!FINAL.has(r.state) && !timedOut) break; // not decided yet: look again next time
        s.next = j + 1;
        if (r.state === 'Refunded' || timedOut) {
          s.streak.push(j);
          if (s.streak.length >= inARow && !s.alerted) { s.alerted = true; out.push({ marketId: m.id, name: m.name, rounds: [...s.streak] }); }
        } else {
          s.streak = []; s.alerted = false;
        }
      }
      mem.set(m.id, s);
    }
    return out;
  };
}

/**
 * Exchange health from the runner's own price requests. record(exchange, ok, detail) after each request (ok: an answer was read,
 * even an empty one; not ok: the request or the answer failed). failing(nowMs) -> [{ exchange, sinceMs, failures, detail }] for each
 * exchange that has failed at least twice and only failed for EXCHANGE_FAIL_MS. Pure apart from its own memory.
 */
export function createExchangeHealth({ failMs = EXCHANGE_FAIL_MS, now = () => Date.now() } = {}) {
  const st = new Map(); // exchange -> { since, failures, detail }
  return {
    record(exchange, ok, detail = '') {
      if (ok) { st.delete(exchange); return; }
      const s = st.get(exchange) ?? { since: now(), failures: 0, detail: '' };
      s.failures++; s.detail = String(detail).slice(0, 120);
      st.set(exchange, s);
    },
    failing(nowMs = now()) {
      return [...st].filter(([, s]) => s.failures >= 2 && nowMs - s.since >= failMs).map(([exchange, s]) => ({ exchange, sinceMs: s.since, failures: s.failures, detail: s.detail }));
    },
  };
}

const ABI = [
  { type: 'function', name: 'guard', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'numerator', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'denominator', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'description', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'latestRoundData', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint80' }, { type: 'int256' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'uint80' }] },
];

/**
 * The Chainlink feeds behind the relays, and how old each one's last answer is. old(relayFeeds, nowSec) -> [{ feed, label, ageSec }]
 * for every Chainlink feed older than maxAgeSec; at most once per everyMs (otherwise []). A relay's guard is either a Chainlink feed
 * (BTC, ETH, SOL relays) or a RatioGuard, whose two legs (numerator, denominator) are the Chainlink feeds. Reads only; a read that
 * fails is skipped (and logged), never alerted.
 */
export function createChainlinkWatch({ read, log = () => {}, now = () => Date.now(), maxAgeSec = CHAINLINK_MAX_AGE_SEC, everyMs = CHAINLINK_CHECK_EVERY_MS }) {
  const legsOf = new Map(); // relay -> [chainlink feed addresses] (fixed at deploy: read once)
  const labels = new Map();
  let lastCheck = -Infinity;
  async function legs(relay) {
    if (!legsOf.has(relay)) {
      const guard = await read(relay, ABI, 'guard');
      let list;
      try { list = [await read(guard, ABI, 'numerator'), await read(guard, ABI, 'denominator')]; } catch { list = [guard]; } // not a RatioGuard
      legsOf.set(relay, list);
    }
    return legsOf.get(relay);
  }
  return async function old(relayFeeds, nowSec) {
    if (now() - lastCheck < everyMs) return [];
    lastCheck = now();
    const feeds = new Set();
    for (const relay of new Set(relayFeeds)) {
      try { for (const f of await legs(relay)) feeds.add(f); } catch (e) { log(`alerts: could not read the guard of relay ${relay} (${String(e.shortMessage || e.message).slice(0, 80)})`); }
    }
    const out = [];
    for (const feed of feeds) {
      try {
        if (!labels.has(feed)) labels.set(feed, await read(feed, ABI, 'description'));
        const r = await read(feed, ABI, 'latestRoundData');
        const ageSec = nowSec - Number(r[3]);
        if (ageSec > maxAgeSec) out.push({ feed, label: labels.get(feed), ageSec });
      } catch (e) { log(`alerts: could not read Chainlink ${feed} (${String(e.shortMessage || e.message).slice(0, 80)})`); }
    }
    return out;
  };
}

/** The four checks' phone messages, in plain words. */
export const MESSAGES = {
  refunds: (x) => `${x.name}: ${x.rounds.length} rounds in a row with calls on both sides were refunded (rounds ${x.rounds.join(', ')}). Players got their money back but no result. Read the runner log for "price not sent", "FAILED" or "only ... trades".`,
  exchange: (x, nowMs = Date.now()) => `${x.exchange} has failed every price request for ${Math.round((nowMs - x.sinceMs) / 60_000)} minutes (${x.failures} failures; last: ${x.detail}). Rounds that need it may refund.`,
  chainlink: (x) => `Chainlink ${x.label} (${x.feed}) last updated ${(x.ageSec / 3600).toFixed(1)} hours ago. After 25 h the ratio guard refuses it and after 26 h the relay does: rounds would refund. Nothing to fix on our side; watch it.`,
  gas: (wei) => `The runner wallet holds ${(Number(wei) / 1e18).toFixed(3)} USDC, under 1 USDC. Top it up (docs/RUNBOOK.md, section 6); under 0.10 it stops.`,
};
