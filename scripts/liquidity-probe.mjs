// Matchup: can SOL and HYPE get a fair price from a combined median across several exchanges? READ ONLY.
// (docs/RATIO_MAINNET_CHECKLIST.md, "Later: SOL vs BTC": SOL needs a deeper source than Bitfinex alone; HYPE is thinner still.)
//
//   node scripts/liquidity-probe.mjs                     one sample: print it and add it to the log file
//   node scripts/liquidity-probe.mjs --every 60          a sample every 60 s, for ever (Ctrl+C stops it; the server runs it as a service)
//   node scripts/liquidity-probe.mjs --summary           per coin: trades per window, thin windows, price gaps between exchanges
//   node scripts/liquidity-probe.mjs --summary --days 7  the same, for the last 7 days only
//   --file <path>                                        another log file (default data/liquidity-probe.jsonl)
//
// No keys, no wallet, no transactions: public market data only. It does not read .env.
//
// What one sample is. At time T, the windows close at T - SETTLE_SEC (so each exchange's history already has every trade in them)
// and last 60 s and 90 s, the runner's two window lengths (runner/exchangePrices.mjs WINDOWS: BTC 60 s, ETH 90 s). A trade counts
// when from <= time < to, and a window's price is the median of its trades' prices (each trade counts once, whatever its size),
// the runner's own rule and median(). Fewer than MIN_TRADES (3) trades means the runner would have no price.
// For each coin (SOL/USD, HYPE/USD) and each exchange (Bitfinex, Coinbase, Kraken, Bitstamp), and for all of them together:
//   the number of trades in each window and its median price; and, per window, how far apart the exchanges' medians are
//   (highest minus lowest, over the combined median, in basis points: 100 bps = 1%).
// An exchange that does not list the pair is logged as "not listed" and asked again only every NOT_LISTED_RECHECK_MS.
// A request that fails is logged with its error (the sample still has the other exchanges), so gaps in the data are visible.
// Requests go one after another, REQUEST_GAP_MS apart: 8 requests a minute in all, 2 of them to Bitfinex (shared with the runner).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

import { median } from '../runner/exchangePrices.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_FILE = path.join(ROOT, 'data', 'liquidity-probe.jsonl');
export const WINDOW_SECONDS = [60, 90];
export const MIN_TRADES = 3; // runner/exchangePrices.mjs WINDOWS minTrades
export const SETTLE_SEC = 5;
export const MIN_EVERY_SECONDS = 60; // Bitfinex is shared with the runner: never sample more often than once a minute
export const REQUEST_GAP_MS = 1_500;
export const REQUEST_TIMEOUT_MS = 12_000; // Bitstamp's last hour of SOL trades (~75 kB) took about 5 s when measured
export const NOT_LISTED_RECHECK_MS = 6 * 3600_000;
const USER_AGENT = 'liquidity-probe/1.0'; // a generic name: some exchanges refuse requests without one

export const EXCHANGES = ['bitfinex', 'coinbase', 'kraken', 'bitstamp'];
/** Each coin's USD pair as each exchange names it. */
export const PAIRS = {
  SOL: { bitfinex: 'tSOLUSD', coinbase: 'SOL-USD', kraken: 'SOLUSD', bitstamp: 'solusd' },
  HYPE: { bitfinex: 'tHYPE:USD', coinbase: 'HYPE-USD', kraken: 'HYPEUSD', bitstamp: 'hypeusd' },
};

/** The command line. Returns { every, summary, days, file, error }. Pure. */
export function parseArgs(args) {
  const out = { every: 0, summary: false, days: null, file: DEFAULT_FILE, error: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--summary') out.summary = true;
    else if (a === '--every' || a === '--days' || a === '--file') {
      const v = args[++i];
      if (v === undefined) return { ...out, error: `${a} needs a value` };
      if (a === '--file') out.file = path.resolve(v);
      else {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return { ...out, error: `${a} must be a number above 0` };
        if (a === '--every') {
          if (n < MIN_EVERY_SECONDS) return { ...out, error: `--every must be at least ${MIN_EVERY_SECONDS} seconds (Bitfinex is shared with the runner)` };
          out.every = Math.floor(n);
        } else out.days = n;
      }
    } else return { ...out, error: `unknown argument "${a}"` };
  }
  if (out.summary && out.every) return { ...out, error: '--summary and --every cannot be used together' };
  return out;
}

// ---- reading each exchange's public trades: the request, and its answer as [{ ms, price }] (pure) ----

/** A pair the exchange does not list: logged as such, not as a failure. */
export class NotListed extends Error {}

const num = (v) => (typeof v === 'number' ? v : Number(v));
const valid = (t) => Number.isFinite(t.ms) && Number.isFinite(t.price) && t.price > 0;

/**
 * Each exchange: url(pair, fromSec, toSec) for the public trades, and parse(status, body) -> { trades, complete } or a throw.
 * `complete` is false when the answer may not reach back to the window's start (the exchange caps how many trades it returns):
 * the count is then a lower bound, and the entry says so.
 */
export const SOURCES = {
  // GET /v2/trades/<symbol>/hist  ->  [[id, time ms, amount, price], ...] (start, end, sort=1: oldest first, as the runner asks)
  bitfinex: {
    url: (pair, fromSec, toSec) => `https://api-pub.bitfinex.com/v2/trades/${pair}/hist?start=${fromSec * 1000}&end=${toSec * 1000 - 1}&limit=10000&sort=1`,
    parse(status, body) {
      if (Array.isArray(body) && body[0] === 'error') {
        if (/symbol/i.test(String(body[2]))) throw new NotListed(`Bitfinex: ${body[2]}`);
        throw new Error(`Bitfinex error ${body[1]}: ${body[2]}`);
      }
      if (status !== 200 || !Array.isArray(body)) throw new Error(`Bitfinex HTTP ${status}`);
      const trades = body.map((t) => ({ ms: num(t?.[1]), price: num(t?.[3]) })).filter(valid);
      return { trades, complete: body.length < 10000 };
    },
  },
  // GET /products/<id>/trades?limit=1000  ->  [{ time ISO, price "..", size "..", ... }, ...] newest first
  coinbase: {
    url: (pair) => `https://api.exchange.coinbase.com/products/${pair}/trades?limit=1000`,
    parse(status, body, fromSec) {
      if (status === 404 || /not ?found/i.test(String(body?.message ?? ''))) throw new NotListed(`Coinbase: ${body?.message ?? 'not found'}`);
      if (status !== 200 || !Array.isArray(body)) throw new Error(`Coinbase HTTP ${status}${body?.message ? `: ${body.message}` : ''}`);
      const trades = body.map((t) => ({ ms: Date.parse(t?.time), price: num(t?.price) })).filter(valid);
      const oldest = Math.min(...trades.map((t) => t.ms));
      return { trades, complete: body.length < 1000 || oldest < fromSec * 1000 };
    },
  },
  // GET /0/public/Trades?pair=<pair>&since=<sec>  ->  { error: [], result: { <name>: [[price, volume, time s, ...], ...], last } }
  kraken: {
    url: (pair, fromSec) => `https://api.kraken.com/0/public/Trades?pair=${pair}&since=${fromSec - 1}&count=1000`,
    parse(status, body) {
      const errs = Array.isArray(body?.error) ? body.error.join('; ') : '';
      if (/unknown asset pair/i.test(errs)) throw new NotListed(`Kraken: ${errs}`);
      if (errs) throw new Error(`Kraken: ${errs}`);
      if (status !== 200 || !body?.result) throw new Error(`Kraken HTTP ${status}`);
      const key = Object.keys(body.result).find((k) => k !== 'last');
      const rows = key ? body.result[key] : [];
      const trades = rows.map((t) => ({ ms: Math.round(num(t?.[2]) * 1000), price: num(t?.[0]) })).filter(valid);
      return { trades, complete: rows.length < 1000 };
    },
  },
  // GET /api/v2/transactions/<pair>/?time=hour  ->  [{ date "sec", price "..", amount "..", ... }, ...] newest first, the last hour
  bitstamp: {
    url: (pair) => `https://www.bitstamp.net/api/v2/transactions/${pair}/?time=hour`,
    parse(status, body) {
      if (status === 404 || (body && !Array.isArray(body) && /not found|invalid|unknown/i.test(JSON.stringify(body)))) throw new NotListed(`Bitstamp: ${status === 404 ? 'HTTP 404' : JSON.stringify(body).slice(0, 120)}`);
      if (status !== 200 || !Array.isArray(body)) throw new Error(`Bitstamp HTTP ${status}`);
      const trades = body.map((t) => ({ ms: num(t?.date) * 1000, price: num(t?.price) })).filter(valid);
      return { trades, complete: true };
    },
  },
};

// ---- counting (pure) ----

/** The trades with fromSec <= time < toSec (the runner's rule), and their median price (null when there is none). Pure. */
export function windowStats(trades, fromSec, toSec) {
  const prices = trades.filter((t) => t.ms >= fromSec * 1000 && t.ms < toSec * 1000).map((t) => t.price);
  return { n: prices.length, median: prices.length ? median(prices) : null };
}

/** How far apart the exchanges' medians are: (highest - lowest) / combined median, in bps to 0.01. Null with fewer than 2. Pure. */
export function spreadBps(medians, combined) {
  const m = medians.filter((v) => typeof v === 'number');
  if (m.length < 2 || !(combined > 0)) return null;
  return Math.round(((Math.max(...m) - Math.min(...m)) / combined) * 1e6) / 100;
}

/**
 * One coin's part of a sample, from each exchange's result ({ trades, complete } | { error } | { notListed }) and the window close.
 * Per exchange and combined: { w60: { n, median }, w90: { n, median } }; spread per window over the exchanges with trades. Pure.
 */
export function coinEntry(results, closeSec) {
  const exchanges = {};
  const all = [];
  const missing = [];
  for (const ex of EXCHANGES) {
    const r = results[ex];
    if (!r) continue;
    if (r.notListed) { exchanges[ex] = { notListed: r.notListed }; continue; }
    if (r.error) { exchanges[ex] = { error: r.error }; missing.push(ex); continue; }
    const e = {};
    for (const w of WINDOW_SECONDS) e[`w${w}`] = windowStats(r.trades, closeSec - w, closeSec);
    if (r.complete === false) e.partial = true; // the exchange's answer was capped: the counts are a lower bound
    exchanges[ex] = e;
    all.push(...r.trades);
  }
  const combined = {};
  const spread = {};
  for (const w of WINDOW_SECONDS) {
    combined[`w${w}`] = windowStats(all, closeSec - w, closeSec);
    spread[`w${w}`] = spreadBps(Object.values(exchanges).map((e) => e[`w${w}`]?.median), combined[`w${w}`].median);
  }
  return { exchanges, combined, spreadBps: spread, ...(missing.length ? { failed: missing } : {}) };
}

// ---- the summary (pure) ----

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

/** Counts of trades in one kind of window: typical (median), low (10th percentile), and the share under MIN_TRADES. Pure. */
function windowCounts(counts) {
  const s = [...counts].sort((a, b) => a - b);
  if (!s.length) return null;
  const thin = s.filter((n) => n < MIN_TRADES).length;
  return { windows: s.length, median: percentile(s, 0.5), p10: percentile(s, 0.1), thinPct: Math.round((thin / s.length) * 1000) / 10 };
}

/**
 * Per coin, over the entries at or after sinceSec: for each exchange and combined, the trades per 60 s and 90 s window and how often
 * a window had fewer than MIN_TRADES; the typical and worst gap between the exchanges' medians; and how many samples failed. Pure.
 */
export function summarize(entries, { sinceSec = null } = {}) {
  const use = entries.filter((e) => e && typeof e.t === 'number' && (sinceSec === null || e.t >= sinceSec));
  const out = { samples: use.length, from: use[0]?.iso ?? null, to: use.at(-1)?.iso ?? null, coins: {} };
  for (const coin of Object.keys(PAIRS)) {
    const rows = use.map((e) => e.coins?.[coin]).filter(Boolean);
    const c = { samples: rows.length, exchanges: {}, combined: {}, spread: {}, failedSamples: rows.filter((r) => r.failed?.length).length };
    for (const ex of EXCHANGES) {
      const got = rows.map((r) => r.exchanges?.[ex]).filter(Boolean);
      const ok = got.filter((x) => !x.error && !x.notListed);
      const notListed = got.find((x) => x.notListed)?.notListed ?? null;
      c.exchanges[ex] = {
        listed: ok.length > 0 || !notListed,
        notListed: ok.length ? null : notListed,
        failed: got.filter((x) => x.error).length,
        partial: ok.filter((x) => x.partial).length,
      };
      for (const w of WINDOW_SECONDS) c.exchanges[ex][`w${w}`] = windowCounts(ok.map((x) => x[`w${w}`]?.n).filter((n) => typeof n === 'number'));
    }
    for (const w of WINDOW_SECONDS) {
      c.combined[`w${w}`] = windowCounts(rows.map((r) => r.combined?.[`w${w}`]?.n).filter((n) => typeof n === 'number'));
      const gaps = rows.map((r) => r.spreadBps?.[`w${w}`]).filter((v) => typeof v === 'number').sort((a, b) => a - b);
      c.spread[`w${w}`] = gaps.length ? { windows: gaps.length, median: percentile(gaps, 0.5), p95: percentile(gaps, 0.95), max: gaps.at(-1) } : null;
    }
    out.coins[coin] = c;
  }
  return out;
}

const NAMES = { bitfinex: 'Bitfinex', coinbase: 'Coinbase', kraken: 'Kraken', bitstamp: 'Bitstamp' };

/** The summary as plain lines. Pure. */
export function summaryText(s, { days = null, unreadable = 0 } = {}) {
  const lines = [];
  lines.push(`SOL and HYPE trades per window, Bitfinex, Coinbase, Kraken and Bitstamp${days ? `, last ${days} day(s)` : ''}`);
  if (!s.samples) { lines.push('No samples yet.'); return lines.join('\n'); }
  lines.push(`${s.samples} samples from ${s.from} to ${s.to}${unreadable ? `; ${unreadable} unreadable line(s)` : ''}.`);
  lines.push(`A window is the runner's: 60 s or 90 s of trades, median price, no price with fewer than ${MIN_TRADES} trades.`);
  const cell = (x) => (x ? `typical ${x.median}, low ${x.p10}, under ${MIN_TRADES} in ${x.thinPct}%` : 'no data');
  for (const [coin, c] of Object.entries(s.coins)) {
    lines.push('', `${coin}/USD (${c.samples} samples, ${c.failedSamples} with at least one failed request)`);
    for (const ex of EXCHANGES) {
      const x = c.exchanges[ex];
      if (!x.listed) { lines.push(`  ${NAMES[ex].padEnd(9)} not listed (${x.notListed})`); continue; }
      const extra = [x.failed ? `${x.failed} failed` : null, x.partial ? `${x.partial} capped (counts are a lower bound)` : null].filter(Boolean).join(', ');
      lines.push(`  ${NAMES[ex].padEnd(9)} 60 s: ${cell(x.w60)} | 90 s: ${cell(x.w90)}${extra ? ` | ${extra}` : ''}`);
    }
    lines.push(`  ${'Combined'.padEnd(9)} 60 s: ${cell(c.combined.w60)} | 90 s: ${cell(c.combined.w90)}`);
    for (const w of WINDOW_SECONDS) {
      const g = c.spread[`w${w}`];
      lines.push(g
        ? `  Gap between exchanges (${w} s medians, highest minus lowest): typical ${g.median} bps, 95% under ${g.p95} bps, worst ${g.max} bps (${g.windows} windows with 2 or more exchanges)`
        : `  Gap between exchanges (${w} s): not enough windows with 2 or more exchanges`);
    }
  }
  return lines.join('\n');
}

// ---- one sample (the network part) ----

/**
 * One sample at nowSec: every coin on every exchange, one request after another, gapMs apart. Never throws: a failed request is
 * logged with its error. deps: { fetchJson(url) -> { status, body }, nowSec(), sleep(ms), skip: Map 'coin:ex' -> { until, reason } }.
 */
export async function sample(deps) {
  const now = Math.floor(deps.nowSec());
  const closeSec = now - SETTLE_SEC;
  const fromSec = closeSec - Math.max(...WINDOW_SECONDS);
  const entry = { t: now, iso: new Date(now * 1000).toISOString(), closeSec, coins: {} };
  let first = true;
  for (const [coin, names] of Object.entries(PAIRS)) {
    const results = {};
    for (const ex of EXCHANGES) {
      const key = `${coin}:${ex}`;
      const skip = deps.skip?.get(key);
      if (skip && skip.until > Date.now()) { results[ex] = { notListed: skip.reason }; continue; }
      if (!first) await deps.sleep(deps.gapMs ?? REQUEST_GAP_MS);
      first = false;
      try {
        const { status, body } = await deps.fetchJson(SOURCES[ex].url(names[ex], fromSec, closeSec));
        results[ex] = SOURCES[ex].parse(status, body, fromSec);
        deps.skip?.delete(key);
      } catch (e) {
        if (e instanceof NotListed) {
          results[ex] = { notListed: e.message };
          deps.skip?.set(key, { until: Date.now() + NOT_LISTED_RECHECK_MS, reason: e.message });
        } else results[ex] = { error: String(e?.message || e).slice(0, 200) };
      }
    }
    entry.coins[coin] = coinEntry(results, closeSec);
  }
  return entry;
}

const shortLine = (e) => Object.entries(e.coins).map(([coin, c]) => {
  const ex = EXCHANGES.map((x) => {
    const r = c.exchanges[x];
    if (!r) return null;
    if (r.notListed) return `${NAMES[x]} -`;
    if (r.error) return `${NAMES[x]} failed`;
    return `${NAMES[x]} ${r.w60.n}/${r.w90.n}`;
  }).filter(Boolean).join(', ');
  const g = c.spreadBps.w90;
  return `${coin}: ${ex}; combined ${c.combined.w60.n}/${c.combined.w90.n}${g !== null ? `, gap ${g} bps` : ''}`;
}).join('  |  ');

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { message: text.slice(0, 120) }; }
  return { status: res.status, body };
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.error) { console.error('STOP: ' + opt.error); process.exit(1); }

  if (opt.summary) {
    if (!fs.existsSync(opt.file)) { console.error(`STOP: no log file at ${opt.file} yet.`); process.exit(1); }
    const { entries, unreadable } = parseLog(fs.readFileSync(opt.file, 'utf8'));
    const sinceSec = opt.days ? Math.floor(Date.now() / 1000 - opt.days * 86400) : null;
    console.log(summaryText(summarize(entries, { sinceSec }), { days: opt.days, unreadable }));
    return;
  }

  const deps = { fetchJson, nowSec: () => Date.now() / 1000, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), skip: new Map() };
  fs.mkdirSync(path.dirname(opt.file), { recursive: true });
  const once = async () => {
    try {
      const e = await sample(deps);
      fs.appendFileSync(opt.file, JSON.stringify(e) + '\n');
      console.log(`${e.iso}  trades in 60 s/90 s  ${shortLine(e)}`);
    } catch (e) { console.error(`sample failed: ${e?.message || e}`); } // never stop the loop
  };
  let started = Date.now();
  await once();
  if (!opt.every) return;
  console.log(`Logging a sample every ${opt.every} s to ${opt.file}.`);
  for (;;) {
    // a sample takes 10 to 20 s (8 requests, REQUEST_GAP_MS apart): start one every `every` seconds, so the 60 s windows follow each other
    await new Promise((r) => setTimeout(r, Math.max(1_000, opt.every * 1000 - (Date.now() - started))));
    started = Date.now();
    await once();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error('ERROR: ' + (e?.message || e)); process.exit(1); });
}
