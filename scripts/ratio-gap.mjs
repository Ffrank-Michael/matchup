// Matchup: how far Bitfinex's ETH/BTC is from Chainlink's ETH/USD ÷ BTC/USD on Arc mainnet (PLAN_V3 R1,
// docs/RATIO_MAINNET_CHECKLIST.md "Measure the Bitfinex-vs-Chainlink ratio gap for a week"). READ ONLY.
//
//   node scripts/ratio-gap.mjs                     one sample: print it and add it to the log file
//   node scripts/ratio-gap.mjs --every 300         a sample every 300 s, for ever (Ctrl+C stops it; the server runs it as a service)
//   node scripts/ratio-gap.mjs --summary           the largest and the typical gap in the log file
//   node scripts/ratio-gap.mjs --summary --days 7  the same, for the last 7 days only
//   --file <path>                                  another log file (default data/ratio-gap-mainnet.jsonl)
//   --pair solhype                                 SOL vs HYPE instead of ETH vs BTC (default --pair ethbtc); works with all of the
//                                                  above; its default log file is data/ratio-gap-solhype-mainnet.jsonl
//
// No keys and no transactions: it reads public data only. It does not read .env. The Arc RPC is ARC_MAINNET_RPC_URL from the
// shell if set, otherwise Arc's public RPC.
//
// What one sample is (the same prices the runner would push for an ETH/BTC end price, and the same check the relay makes):
//   Bitfinex  the median of the ETH/USD trades in the last 90 s and of the BTC/USD trades in the last 60 s, both windows closing
//             2 s ago (runner/exchangePrices.mjs, WINDOWS), ratio = ETH * 10^18 / BTC (runner/pairs.mjs ratio18)
//   Chainlink latestRoundData() of the ETH/USD and BTC/USD proxies on Arc mainnet, ratio worked out like RatioGuard._ratio
//   gap       (Bitfinex - Chainlink) / Chainlink, in basis points (100 bps = 1%); the ETH/BTC relay will accept at most 250
// It also logs each coin's own gap (the ETH relay accepts 150 bps, the BTC relay 100) and how old each Chainlink answer is.
// A sample that fails (too few trades, Bitfinex or the RPC down) is logged with its error, so gaps in the data are visible.
//
// SOL vs HYPE (--pair solhype): each leg is priced by the multi-exchange rule (runner/multiMedian.mjs) with the proposed values
// (runner/exchangePrices.mjs PROPOSED_SOL_HYPE_LEG_RULES: 90 s window, at least 5 trades per exchange, at least 2 exchanges,
// an exchange more than 75 bps from the others dropped, two exchanges left held to 25 bps; Coinbase, Kraken, Bitstamp and Bitfinex), from the same readTrades()
// answers the runner would use, for a window that closed settleSec + 1 s ago. ratio = SOL * 10^18 / HYPE from 8-decimal legs (the
// runner's toUsd8 and ratio18); Chainlink is SOL/USD ÷ HYPE/USD on Arc mainnet. When the rule gives no price for a leg, the sample
// is logged as a refund with the rule's reason and whether it was final (not final: an exchange failed, so the runner would have
// asked again). Only an RPC failure makes a failed sample. The summary gives the typical, 95%, 99% and worst gap and how often
// there was no price, and why.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createPublicClient, http } from 'viem';
import { PROPOSED_SOL_HYPE_LEG_RULES } from '../runner/exchangePrices.mjs';
import { multiMedian } from '../runner/multiMedian.mjs';
import { readTrades, EXCHANGE_NAMES } from '../runner/exchanges.mjs';
import { ratio18, toUsd8 } from '../runner/pairs.mjs';
import { ratioBandBps } from './markets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_FILE = path.join(ROOT, 'data', 'ratio-gap-mainnet.jsonl');
export const PAIRS = ['ethbtc', 'solhype'];
export const DEFAULT_FILES = { ethbtc: DEFAULT_FILE, solhype: path.join(ROOT, 'data', 'ratio-gap-solhype-mainnet.jsonl') };
export const SOLHYPE_BAND_BPS = ratioBandBps('solhype'); // the planned SOL/HYPE relay's band (scripts/markets.mjs PLANNED_RATIO)
export const SOLHYPE_RULES = PROPOSED_SOL_HYPE_LEG_RULES; // { 'SOL/USD': rule, 'HYPE/USD': rule }
export const SOLHYPE_LEGS = [['sol', 'SOL/USD'], ['hype', 'HYPE/USD']];
export const RATIO_BAND_BPS = 250; // the ETH/BTC relay's band (scripts/markets.mjs ratioBandBps('ethbtc'))
export const LEG_BAND_BPS = { eth: 150, btc: 100 }; // the USD relays' bands (scripts/markets.mjs COINS)
export const MIN_EVERY_SECONDS = 60; // Bitfinex is shared with the runner: never sample more often than once a minute

const FEED_ABI = [
  { type: 'function', name: 'latestRoundData', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint80' }, { type: 'int256' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'uint80' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
];

/** The command line. Returns { pair, every, summary, days, file, error }. Pure. */
export function parseArgs(args) {
  const out = { pair: 'ethbtc', every: 0, summary: false, days: null, file: DEFAULT_FILE, error: null };
  let fileGiven = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--summary') out.summary = true;
    else if (a === '--every' || a === '--days' || a === '--file' || a === '--pair') {
      const v = args[++i];
      if (v === undefined) return { ...out, error: `${a} needs a value` };
      if (a === '--file') { out.file = path.resolve(v); fileGiven = true; }
      else if (a === '--pair') {
        if (!PAIRS.includes(v)) return { ...out, error: `--pair must be one of: ${PAIRS.join(', ')}` };
        out.pair = v;
      } else {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return { ...out, error: `${a} must be a number above 0` };
        if (a === '--every') {
          if (n < MIN_EVERY_SECONDS) return { ...out, error: `--every must be at least ${MIN_EVERY_SECONDS} seconds (Bitfinex is shared with the runner)` };
          out.every = Math.floor(n);
        } else out.days = n;
      }
    } else return { ...out, error: `unknown argument "${a}"` };
  }
  if (!fileGiven) out.file = DEFAULT_FILES[out.pair];
  if (out.summary && out.every) return { ...out, error: '--summary and --every cannot be used together' };
  return out;
}

/** ETH/BTC with 18 decimals from two 8-decimal Chainlink answers, exactly as RatioGuard._ratio (8/8): a * 10^26 / (b * 10^8). Pure. */
export const chainlinkRatio18 = (eth8, btc8) => (BigInt(eth8) * 10n ** 26n) / (BigInt(btc8) * 10n ** 8n);

/** (a - b) / b in basis points, to 0.01 bps, signed. a and b are BigInts on the same scale; b > 0. Pure. */
export const gapBps = (a, b) => Number(((BigInt(a) - BigInt(b)) * 1_000_000n) / BigInt(b)) / 100;

/**
 * One log line from a Bitfinex ratio quote (runner/exchangePrices.mjs quote('ETH/BTC 1h', { endsAt })) and the two Chainlink
 * answers ({ answer, updatedAt } each), taken at `now` (unix seconds). Pure.
 */
export function makeEntry(now, q, cl) {
  const eth = q.legs.find((l) => l.pair === 'ETH/USD');
  const btc = q.legs.find((l) => l.pair === 'BTC/USD');
  const clRatio = chainlinkRatio18(cl.eth.answer, cl.btc.answer);
  return {
    t: now,
    iso: new Date(now * 1000).toISOString(),
    gapBps: gapBps(q.price, clRatio),
    bitfinex: Number(q.price) / 1e18,
    chainlink: Number(clRatio) / 1e18,
    eth: { gapBps: gapBps(eth.price, cl.eth.answer), bitfinex: eth.usd, chainlink: Number(cl.eth.answer) / 1e8, trades: eth.trades, chainlinkAgeSec: now - Number(cl.eth.updatedAt) },
    btc: { gapBps: gapBps(btc.price, cl.btc.answer), bitfinex: btc.usd, chainlink: Number(cl.btc.answer) / 1e8, trades: btc.trades, chainlinkAgeSec: now - Number(cl.btc.updatedAt) },
  };
}

/** The value at fraction p (0..1) of a list sorted from small to large (nearest rank). Pure. */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}

/** Reads a JSONL log: the entries, and how many lines could not be read. Pure apart from the text it is given. */
export function parseLog(text) {
  const entries = [];
  let unreadable = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { entries.push(JSON.parse(line)); } catch { unreadable++; }
  }
  return { entries, unreadable };
}

/**
 * The largest and the typical gap over a list of log entries, optionally only those at or after sinceSec. Pure.
 * Returns null when there is no good sample. Gaps are compared by size (a negative gap counts like a positive one).
 */
export function summarize(entries, { sinceSec = null } = {}) {
  const use = entries.filter((e) => sinceSec === null || e.t >= sinceSec);
  const good = use.filter((e) => !e.error && typeof e.gapBps === 'number');
  const failed = use.filter((e) => e.error);
  if (!good.length) return { samples: 0, failed: failed.length, from: use[0]?.iso ?? null, to: use.at(-1)?.iso ?? null };
  const stats = (pick, band) => {
    const vals = good.map(pick).filter((v) => typeof v === 'number');
    const abs = vals.map(Math.abs).sort((a, b) => a - b);
    const worst = good.reduce((w, e) => (Math.abs(pick(e)) > Math.abs(pick(w)) ? e : w));
    return {
      maxAbs: abs.at(-1), maxAt: worst.iso, maxSigned: pick(worst),
      median: percentile(abs, 0.5), p95: percentile(abs, 0.95), p99: percentile(abs, 0.99),
      meanSigned: Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100,
      band, overHalfBand: abs.filter((v) => v > band / 2).length, overBand: abs.filter((v) => v > band).length,
    };
  };
  return {
    samples: good.length, failed: failed.length, from: good[0].iso, to: good.at(-1).iso,
    ratio: stats((e) => e.gapBps, RATIO_BAND_BPS),
    eth: stats((e) => e.eth.gapBps, LEG_BAND_BPS.eth),
    btc: stats((e) => e.btc.gapBps, LEG_BAND_BPS.btc),
    oldestChainlinkSec: { eth: Math.max(...good.map((e) => e.eth.chainlinkAgeSec)), btc: Math.max(...good.map((e) => e.btc.chainlinkAgeSec)) },
  };
}

/** The summary as plain lines. Pure. */
export function summaryText(s, { days = null, unreadable = 0 } = {}) {
  const lines = [];
  lines.push(`Bitfinex ETH/BTC against Chainlink ETH/USD ÷ BTC/USD${days ? `, last ${days} day(s)` : ''}`);
  if (!s.samples) { lines.push(`No good samples yet (${s.failed} failed).`); return lines.join('\n'); }
  lines.push(`${s.samples} samples from ${s.from} to ${s.to}; ${s.failed} failed${unreadable ? `; ${unreadable} unreadable line(s)` : ''}.`);
  lines.push('Gaps in basis points (100 bps = 1%), by size:');
  const row = (name, x) => `  ${name.padEnd(8)} max ${x.maxAbs.toFixed(2)} (${x.maxSigned > 0 ? '+' : ''}${x.maxSigned.toFixed(2)} at ${x.maxAt}), typical (median) ${x.median.toFixed(2)}, 95% under ${x.p95.toFixed(2)}, 99% under ${x.p99.toFixed(2)}, average with sign ${x.meanSigned}; band ${x.band}: over half of it ${x.overHalfBand} time(s), over it ${x.overBand} time(s)`;
  lines.push(row('ETH/BTC', s.ratio), row('ETH/USD', s.eth), row('BTC/USD', s.btc));
  lines.push(`Oldest Chainlink answer seen: ETH ${(s.oldestChainlinkSec.eth / 3600).toFixed(1)} h, BTC ${(s.oldestChainlinkSec.btc / 3600).toFixed(1)} h (the RatioGuard refuses a leg over 25 h).`);
  return lines.join('\n');
}

/** One sample. deps: { quote(endsAt) -> ratio quote, readChainlink() -> { eth, btc }, nowSec(), endMargin, settleSec }. */
export async function sample(deps) {
  const now = Math.floor(deps.nowSec());
  try {
    // an end price of a round "ending" now + endMargin - settleSec - 1: both windows closed 3 s ago, like the runner's end price
    const q = await deps.quote(now - deps.settleSec - 1 + deps.endMargin);
    const cl = await deps.readChainlink();
    return makeEntry(now, q, cl);
  } catch (e) {
    return { t: now, iso: new Date(now * 1000).toISOString(), error: String(e?.shortMessage || e?.message || e).slice(0, 300) };
  }
}

// ---------------------------------------------------------------- SOL vs HYPE ----------------------------------------------------

/** The kind of "no price", for grouping in the summary: from a multiMedian reason. Pure. */
export function refundKind(reason, final) {
  const kind = /^only \d+ exchange/.test(reason) ? 'too few exchanges with enough trades'
    : /^the exchanges disagree/.test(reason) ? 'the exchanges disagree (outlier limit)'
      : reason;
  return final ? kind : `${kind}, while an exchange failed (the runner would ask again)`;
}

/**
 * One leg's part of a log line from a multiMedian() result and its Chainlink answer ({ answer, updatedAt }), at `now`. Pure.
 * { ok, usd, price8, gapBps, chainlink, chainlinkAgeSec, trades, used, dropped, spreadBps, exchanges } or, without a price,
 * { ok: false, reason, final, chainlink, chainlinkAgeSec, exchanges }.
 */
export function legEntry(now, r, cl) {
  const exchanges = Object.fromEntries(Object.entries(r.exchanges).map(([ex, p]) => [ex, { n: p.n, median: p.median, ...(p.why ? { why: p.why } : {}) }]));
  const base = { chainlink: Number(cl.answer) / 1e8, chainlinkAgeSec: now - Number(cl.updatedAt), exchanges };
  if (!r.ok) return { ok: false, reason: r.reason, final: r.final, ...base };
  const price8 = toUsd8(r.usd);
  return { ok: true, usd: r.usd, price8: String(price8), gapBps: gapBps(price8, cl.answer), ...base, trades: r.trades, used: r.used, dropped: r.dropped, spreadBps: r.spreadBps };
}

/**
 * One SOL/HYPE log line: the two legs' multiMedian() results ({ sol, hype }) and Chainlink answers ({ sol, hype }), for the window
 * [fromSec, toSec), taken at `now`. Without a price for either leg it is a refund: refund true, gapBps null, and why. Pure.
 */
export function makeSolHypeEntry(now, fromSec, toSec, r, cl) {
  const sol = legEntry(now, r.sol, cl.sol), hype = legEntry(now, r.hype, cl.hype);
  const clRatio = chainlinkRatio18(cl.sol.answer, cl.hype.answer);
  const head = { t: now, iso: new Date(now * 1000).toISOString(), pair: 'SOL/HYPE', windowFrom: fromSec, windowTo: toSec, chainlink: Number(clRatio) / 1e18 };
  if (!sol.ok || !hype.ok) {
    const why = [['SOL', sol], ['HYPE', hype]].filter(([, l]) => !l.ok).map(([n, l]) => ({ leg: n, reason: l.reason, final: l.final, kind: refundKind(l.reason, l.final) }));
    return { ...head, refund: true, gapBps: null, ours: null, why, sol, hype };
  }
  const ours = ratio18(BigInt(sol.price8), BigInt(hype.price8));
  return { ...head, refund: false, gapBps: gapBps(ours, clRatio), ours: Number(ours) / 1e18, sol, hype };
}

/**
 * One SOL/HYPE sample. deps: { nowSec(), rules: { 'SOL/USD', 'HYPE/USD' }, readTrades(ex, pair, fromSec, toSec),
 * readChainlink() -> { sol, hype } }. Both legs use the same window (the two rules have the same seconds and settleSec);
 * every exchange of a leg is asked at once, as the runner does, and the legs one after the other.
 */
export async function sampleSolHype(deps) {
  const now = Math.floor(deps.nowSec());
  const rules = deps.rules;
  const iso = new Date(now * 1000).toISOString();
  try {
    const [sr, hr] = [rules['SOL/USD'], rules['HYPE/USD']];
    if (sr.seconds !== hr.seconds || sr.settleSec !== hr.settleSec) throw new Error('the SOL and HYPE rules have different windows');
    const toSec = now - sr.settleSec - 1;
    const fromSec = toSec - sr.seconds;
    const r = {};
    for (const [leg, pair] of SOLHYPE_LEGS) {
      const rule = rules[pair];
      const answers = await Promise.all(rule.sources.map((ex) => deps.readTrades(ex, pair, fromSec, toSec)));
      r[leg] = multiMedian(Object.fromEntries(rule.sources.map((ex, i) => [ex, answers[i]])), fromSec, toSec, rule);
    }
    const cl = await deps.readChainlink();
    return makeSolHypeEntry(now, fromSec, toSec, r, cl);
  } catch (e) {
    return { t: now, iso, pair: 'SOL/HYPE', error: String(e?.shortMessage || e?.message || e).slice(0, 300) };
  }
}

/** Gap statistics by size over a list of { gap, iso }: typical (median), 95%, 99%, worst with its sign and time. Pure. */
export function gapStats(items, band = null) {
  if (!items.length) return null;
  const abs = items.map((x) => Math.abs(x.gap)).sort((a, b) => a - b);
  const worst = items.reduce((w, x) => (Math.abs(x.gap) > Math.abs(w.gap) ? x : w));
  return {
    n: items.length, median: percentile(abs, 0.5), p95: percentile(abs, 0.95), p99: percentile(abs, 0.99),
    maxAbs: abs.at(-1), maxSigned: worst.gap, maxAt: worst.iso,
    meanSigned: Math.round((items.reduce((s, x) => s + x.gap, 0) / items.length) * 100) / 100,
    ...(band ? { band, overHalfBand: abs.filter((v) => v > band / 2).length, overBand: abs.filter((v) => v > band).length } : {}),
  };
}

/** The SOL/HYPE summary over log entries (optionally only those at or after sinceSec). Pure. */
export function summarizeSolHype(entries, { sinceSec = null } = {}) {
  const use = entries.filter((e) => e.pair === 'SOL/HYPE' && (sinceSec === null || e.t >= sinceSec));
  const failed = use.filter((e) => e.error).length;
  const good = use.filter((e) => !e.error && typeof e.refund === 'boolean');
  const out = { samples: good.length, failed, from: (good[0] ?? use[0])?.iso ?? null, to: (good.at(-1) ?? use.at(-1))?.iso ?? null };
  if (!good.length) return out;
  const priced = good.filter((e) => !e.refund);
  const refunds = good.filter((e) => e.refund);
  const byKind = {};
  for (const e of refunds) for (const w of e.why) byKind[`${w.leg}: ${w.kind}`] = (byKind[`${w.leg}: ${w.kind}`] ?? 0) + 1;
  const legs = {};
  for (const [leg] of SOLHYPE_LEGS) {
    const ok = good.filter((e) => e[leg]?.ok);
    const counted = {};
    for (const e of good) for (const [ex, p] of Object.entries(e[leg]?.exchanges ?? {})) {
      counted[ex] ??= { counted: 0, of: 0 };
      counted[ex].of++;
      if (!p.why) counted[ex].counted++;
    }
    legs[leg] = {
      noPrice: good.length - ok.length,
      gap: gapStats(ok.map((e) => ({ gap: e[leg].gapBps, iso: e.iso }))),
      counted,
      oldestChainlinkSec: Math.max(...good.map((e) => e[leg].chainlinkAgeSec)),
    };
  }
  return {
    ...out,
    priced: priced.length,
    refunds: refunds.length,
    notFinal: refunds.filter((e) => e.why.some((w) => !w.final)).length,
    byKind: Object.entries(byKind).sort((a, b) => b[1] - a[1]),
    ratio: gapStats(priced.map((e) => ({ gap: e.gapBps, iso: e.iso })), SOLHYPE_BAND_BPS),
    legs,
  };
}

const pct = (n, of) => `${of ? Math.round((n / of) * 1000) / 10 : 0}%`;

/** The SOL/HYPE summary as plain lines. Pure. */
export function summaryTextSolHype(s, { days = null, unreadable = 0, rules = SOLHYPE_RULES } = {}) {
  const r = rules['SOL/USD'];
  const lines = [];
  lines.push(`SOL/HYPE from several exchanges against Chainlink SOL/USD ÷ HYPE/USD${days ? `, last ${days} day(s)` : ''}`);
  lines.push(`Rule: ${r.seconds} s windows, at least ${r.minPerExchange} trades per exchange, at least ${r.minExchanges} exchanges, outlier limit ${r.outlierBps} bps${r.twoExchangeBps && r.twoExchangeBps !== r.outlierBps ? `, ${r.twoExchangeBps} bps with only 2 exchanges` : ''}; ${r.sources.map((ex) => EXCHANGE_NAMES[ex] ?? ex).join(', ')}.`);
  if (!s.samples) { lines.push(`No good samples yet (${s.failed} failed).`); return lines.join('\n'); }
  lines.push(`${s.samples} samples from ${s.from} to ${s.to}; ${s.failed} failed (RPC)${unreadable ? `; ${unreadable} unreadable line(s)` : ''}.`);
  lines.push(`No price (the round would refund): ${s.refunds} of ${s.samples} (${pct(s.refunds, s.samples)})${s.notFinal ? `, ${s.notFinal} of them while an exchange failed (the runner would ask again)` : ''}.`);
  for (const [kind, n] of s.byKind) lines.push(`  ${kind}: ${n} (${pct(n, s.samples)})`);
  const row = (name, x) => (x
    ? `  ${name.padEnd(9)} typical (median) ${x.median.toFixed(2)}, 95% under ${x.p95.toFixed(2)}, 99% under ${x.p99.toFixed(2)}, worst ${x.maxAbs.toFixed(2)} (${x.maxSigned > 0 ? '+' : ''}${x.maxSigned.toFixed(2)} at ${x.maxAt}), average with sign ${x.meanSigned}${x.band ? `; band ${x.band}: over half of it ${x.overHalfBand} time(s), over it ${x.overBand} time(s)` : ''} (${x.n} priced)`
    : `  ${name.padEnd(9)} no priced sample`);
  lines.push('Gaps to Chainlink in basis points (100 bps = 1%), by size:');
  lines.push(row('SOL/HYPE', s.ratio), row('SOL/USD', s.legs.sol.gap), row('HYPE/USD', s.legs.hype.gap));
  for (const [leg, name] of [['sol', 'SOL/USD'], ['hype', 'HYPE/USD']]) {
    const c = s.legs[leg].counted;
    lines.push(`${name} exchanges that counted: ${Object.entries(c).map(([ex, x]) => `${EXCHANGE_NAMES[ex] ?? ex} ${pct(x.counted, x.of)}`).join(', ')}; no price ${s.legs[leg].noPrice} time(s)`);
  }
  lines.push(`Oldest Chainlink answer seen: SOL ${(s.legs.sol.oldestChainlinkSec / 3600).toFixed(1)} h, HYPE ${(s.legs.hype.oldestChainlinkSec / 3600).toFixed(1)} h (the RatioGuard refuses a leg over 25 h).`);
  return lines.join('\n');
}

const legShort = (name, l) => (l.ok
  ? `${name} ${l.usd.toPrecision(6)} (${l.gapBps.toFixed(2)} bps, ${l.used.length} exchanges, ${l.trades} trades)`
  : `${name} no price: ${l.reason}`);

const shortLineSolHype = (e) => (e.error
  ? `${e.iso}  no sample: ${e.error}`
  : `${e.iso}  SOL/HYPE ${e.refund ? 'NO PRICE (refund)' : `gap ${e.gapBps.toFixed(2)} bps (ours ${e.ours.toPrecision(8)}, Chainlink ${e.chainlink.toPrecision(8)})`}; ${legShort('SOL', e.sol)}; ${legShort('HYPE', e.hype)}; Chainlink ages SOL ${e.sol.chainlinkAgeSec} s, HYPE ${e.hype.chainlinkAgeSec} s`);

const shortLine = (e) => (e.error
  ? `${e.iso}  no sample: ${e.error}`
  : `${e.iso}  ETH/BTC gap ${e.gapBps.toFixed(2)} bps (Bitfinex ${e.bitfinex.toPrecision(8)}, Chainlink ${e.chainlink.toPrecision(8)}); ETH ${e.eth.gapBps.toFixed(2)} bps, BTC ${e.btc.gapBps.toFixed(2)} bps; Chainlink ages ETH ${e.eth.chainlinkAgeSec} s, BTC ${e.btc.chainlinkAgeSec} s`);

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.error) { console.error('STOP: ' + opt.error); process.exit(1); }

  if (opt.summary) {
    if (!fs.existsSync(opt.file)) { console.error(`STOP: no log file at ${opt.file} yet.`); process.exit(1); }
    const { entries, unreadable } = parseLog(fs.readFileSync(opt.file, 'utf8'));
    const sinceSec = opt.days ? Math.floor(Date.now() / 1000 - opt.days * 86400) : null;
    if (opt.pair === 'solhype') console.log(summaryTextSolHype(summarizeSolHype(entries, { sinceSec }), { days: opt.days, unreadable }));
    else console.log(summaryText(summarize(entries, { sinceSec }), { days: opt.days, unreadable }));
    return;
  }

  const { NETWORKS, arcChain } = await import('./lib.mjs');
  const { CHAINLINK_MAINNET, PLANNED_COINS } = await import('./markets.mjs');
  const { createExchangePrices, WINDOW_SETTLE_SEC } = await import('../runner/exchangePrices.mjs');
  const { CFG } = await import('../runner/config.mjs');
  const net = NETWORKS.mainnet;
  const rpc = process.env.ARC_MAINNET_RPC_URL || net.rpc;
  const pub = createPublicClient({ chain: arcChain(net, rpc), transport: http(rpc) });
  if ((await pub.getChainId()) !== net.id) { console.error(`STOP: the RPC is not Arc mainnet (${net.id}).`); process.exit(1); }
  const leg = async (address) => {
    const [dec, r] = await Promise.all([
      pub.readContract({ address, abi: FEED_ABI, functionName: 'decimals' }),
      pub.readContract({ address, abi: FEED_ABI, functionName: 'latestRoundData' }),
    ]);
    if (Number(dec) !== 8) throw new Error(`Chainlink ${address} has ${dec} decimals, expected 8`);
    if (r[1] <= 0n) throw new Error(`Chainlink ${address} answered ${r[1]}`);
    return { answer: r[1], updatedAt: r[3] };
  };
  const deps = {
    nowSec: () => Date.now() / 1000,
    endMargin: CFG.endMargin,
    settleSec: WINDOW_SETTLE_SEC,
    // a fresh price reader for every sample, so one big move between two samples is never refused as a "jump"
    quote: (endsAt) => createExchangePrices().quote('ETH/BTC 1h', { endsAt }),
    readChainlink: async () => {
      const [eth, btc] = await Promise.all([leg(CHAINLINK_MAINNET.eth), leg(CHAINLINK_MAINNET.btc)]);
      return { eth, btc };
    },
  };
  const solHypeDeps = {
    nowSec: () => Date.now() / 1000,
    rules: SOLHYPE_RULES,
    readTrades: (ex, pair, fromSec, toSec) => readTrades(ex, pair, fromSec, toSec),
    readChainlink: async () => {
      const [sol, hype] = await Promise.all([leg(CHAINLINK_MAINNET.sol), leg(PLANNED_COINS.hype.chainlinkMainnet)]);
      return { sol, hype };
    },
  };
  const solHype = opt.pair === 'solhype';
  fs.mkdirSync(path.dirname(opt.file), { recursive: true });
  const once = async () => {
    const e = solHype ? await sampleSolHype(solHypeDeps) : await sample(deps);
    fs.appendFileSync(opt.file, JSON.stringify(e) + '\n');
    console.log(solHype ? shortLineSolHype(e) : shortLine(e));
  };
  await once();
  if (!opt.every) return;
  console.log(`Logging a sample every ${opt.every} s to ${opt.file}.`);
  for (;;) {
    await new Promise((r) => setTimeout(r, opt.every * 1000));
    await once();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error('ERROR: ' + (e?.shortMessage || e?.message || e)); process.exit(1); });
}
