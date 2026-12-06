// Public trade readers for four exchanges: Bitfinex, Coinbase, Kraken and Bitstamp. Shared by the liquidity probe
// (scripts/liquidity-probe.mjs) and the runner's multi-exchange price rule (runner/multiMedian.mjs, used through
// runner/exchangePrices.mjs only for the coin-vs-coin markets listed in RATIO_LEG_RULES there, SOL/HYPE only).
//
// Public endpoints only: no keys. Each exchange is { url(symbol, fromSec, toSec), parse(status, body, fromSec) }:
//   url    the request for the trades of one pair around a window [fromSec, toSec)
//   parse  the answer as { trades: [{ ms, price }], complete }, or a throw: NotListed when the exchange does not list the pair,
//          any other Error when the answer is unusable. complete is false when the exchange capped the answer and it may not
//          reach back to the window's start (the trades are then a lower bound and must not be used for a price).
// Answer formats as recorded on 1 Dec 2026 (runner/exchanges.test.mjs). Coinbase and Kraken could not be reached from the build
// PC, so their tests use the documented formats; check them against a live answer from the server before relying on them.
//
// Pure apart from fetchJson.

export const EXCHANGES = ['bitfinex', 'coinbase', 'kraken', 'bitstamp'];
export const EXCHANGE_NAMES = { bitfinex: 'Bitfinex', coinbase: 'Coinbase', kraken: 'Kraken', bitstamp: 'Bitstamp' };

/** Each USD pair as each exchange names it (only the pairs a multi-exchange rule may need). */
export const EXCHANGE_SYMBOLS = {
  'SOL/USD': { bitfinex: 'tSOLUSD', coinbase: 'SOL-USD', kraken: 'SOLUSD', bitstamp: 'solusd' },
  'HYPE/USD': { bitfinex: 'tHYPE:USD', coinbase: 'HYPE-USD', kraken: 'HYPEUSD', bitstamp: 'hypeusd' },
};

export const REQUEST_TIMEOUT_MS = 12_000; // Bitstamp's last hour of SOL trades (~75 kB) took about 5 s when measured
const USER_AGENT = 'liquidity-probe/1.0'; // a generic name: some exchanges refuse requests without one

/** A pair the exchange does not list: told apart from a failure. */
export class NotListed extends Error {}

const num = (v) => (typeof v === 'number' ? v : Number(v));
const valid = (t) => Number.isFinite(t.ms) && Number.isFinite(t.price) && t.price > 0;

export const SOURCES = {
  // GET /v2/trades/<symbol>/hist  ->  [[id, time ms, amount, price], ...] (start, end, sort=1: oldest first, as the runner asks).
  // An unknown symbol answers [] with HTTP 200 (recorded): it looks like a window with no trade, not like "not listed".
  bitfinex: {
    url: (symbol, fromSec, toSec) => `https://api-pub.bitfinex.com/v2/trades/${symbol}/hist?start=${fromSec * 1000}&end=${toSec * 1000 - 1}&limit=10000&sort=1`,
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
    url: (symbol) => `https://api.exchange.coinbase.com/products/${symbol}/trades?limit=1000`,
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
    url: (symbol, fromSec) => `https://api.kraken.com/0/public/Trades?pair=${symbol}&since=${fromSec - 1}&count=1000`,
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
    url: (symbol) => `https://www.bitstamp.net/api/v2/transactions/${symbol}/?time=hour`,
    parse(status, body) {
      if (status === 404 || (body && !Array.isArray(body) && /not found|invalid|unknown/i.test(JSON.stringify(body)))) throw new NotListed(`Bitstamp: ${status === 404 ? 'HTTP 404' : JSON.stringify(body).slice(0, 120)}`);
      if (status !== 200 || !Array.isArray(body)) throw new Error(`Bitstamp HTTP ${status}`);
      const trades = body.map((t) => ({ ms: num(t?.date) * 1000, price: num(t?.price) })).filter(valid);
      return { trades, complete: true };
    },
  },
};

/** One public GET: { status, body (parsed JSON, or { message } when it is not JSON) }. Throws on a network error or a timeout. */
export async function fetchJson(url, { fetchFn = fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const res = await fetchFn(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { message: text.slice(0, 120) }; }
  return { status: res.status, body };
}

/**
 * One exchange's trades for a pair around a window: { trades, complete } | { notListed } | { error }. Never throws.
 * deps: { fetchJson(url) -> { status, body } }.
 */
export async function readTrades(exchange, pair, fromSec, toSec, deps = { fetchJson }) {
  const symbol = EXCHANGE_SYMBOLS[pair]?.[exchange];
  if (!symbol) return { notListed: `${EXCHANGE_NAMES[exchange] ?? exchange}: no symbol for ${pair}` };
  try {
    const { status, body } = await deps.fetchJson(SOURCES[exchange].url(symbol, fromSec, toSec));
    return SOURCES[exchange].parse(status, body, fromSec);
  } catch (e) {
    if (e instanceof NotListed) return { notListed: e.message };
    return { error: String(e?.message || e).slice(0, 200) };
  }
}
