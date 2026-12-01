"use client";

import * as React from "react";

import { COINS, LEG_COINS, LIVE_MATCHUPS, MATCHUPS, type CoinKey, type LegKey, type MarketKey } from "@/lib/markets";
import { ratioCandles } from "@/lib/ratio";

// The ONE source of prices on the site: Bitfinex's free public websocket (no key).
//   wss://api-pub.bitfinex.com/ws/2   channel "candles", key "trade:1m:tBTCUSD" (and ETH, SOL)
// It first sends the last 240 one-minute candles (4 hours), then a message on every trade.
// The live price is the price of the last trade (the close of the newest candle). A round's start
// and end price are NOT simply the last trade: the runner reads the same Bitfinex market and takes the
// middle price of a window of trades for BTC and ETH, a single trade for SOL (runner/exchangePrices.mjs,
// lib/price-rule.ts). The start price the site shows for a round comes from the chain.
//
// Every place on the page takes its price from here, so two places can never disagree.
// Limits (Bitfinex docs): 20 new connections per minute per IP and 25 channels per connection.
// We open ONE connection with 3 channels (4 once a live coin-vs-coin pair uses a leg-only coin such as HYPE) and share it between
// all components. HYPE is quiet on Bitfinex (often no trade for minutes): its candles have gaps, and nothing is invented in between.
// A quiet market only updates when somebody trades; nothing is invented in between.

export type Candle = {
  /** Start of the minute (ms since 1970) */
  t: number;
  open: number;
  close: number;
  high: number;
  low: number;
};

export type FeedStatus = "connecting" | "live" | "reconnecting";

export type FeedState = {
  status: FeedStatus;
  /** 1-minute candles per market, oldest first. null until Bitfinex has sent them. The coin-vs-coin pairs (ETHBTC, SOLBTC) are
   *  worked out from the two coins' own candles (see ratioCandles), so they need no channel of their own. */
  candles: Record<MarketKey, Candle[] | null>;
};

const URL = "wss://api-pub.bitfinex.com/ws/2";
const SYMBOL: Record<CoinKey | LegKey, string> = { BTC: "tBTCUSD", ETH: "tETHUSD", SOL: "tSOLUSD", HYPE: "tHYPE:USD" };
/** The coins the connection subscribes to: the three coins, plus a leg-only coin only while a live pair uses it (no channel for nothing). */
export const FEED_KEYS: readonly (CoinKey | LegKey)[] = [
  ...COINS.map((c) => c.key),
  ...LEG_COINS.filter((l) => LIVE_MATCHUPS.some((p) => [p.a, p.b].some((c) => String(c) === l.key))).map((l) => l.key),
];
const KEEP = 240;
const SILENT_MS = 25_000; // Bitfinex sends a heartbeat every ~15 s; longer silence means a dead connection
const STOP_DELAY_MS = 3_000; // keep the connection a moment after the last listener leaves (page changes, StrictMode)

const EMPTY: FeedState = { status: "connecting", candles: { BTC: null, ETH: null, SOL: null, HYPE: null, ETHBTC: null, SOLBTC: null, SOLHYPE: null } };

/** The coins' candles plus every coin-vs-coin pair worked out from them. */
function withPairs(coins: Record<MarketKey, Candle[] | null>): Record<MarketKey, Candle[] | null> {
  const out = { ...coins };
  for (const p of MATCHUPS) out[p.key] = ratioCandles(coins[p.a], coins[p.b]);
  return out;
}

let state: FeedState = EMPTY;
const listeners = new Set<() => void>();
let ws: WebSocket | null = null;
let running = false;
let attempt = 0;
let lastMessageAt = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let watchdog: ReturnType<typeof setInterval> | undefined;
let stopTimer: ReturnType<typeof setTimeout> | undefined;

function set(next: FeedState) {
  state = { ...next, candles: withPairs(next.candles) };
  listeners.forEach((l) => l());
}

function parseCandle(c: unknown): Candle | null {
  if (!Array.isArray(c) || c.length < 6) return null;
  const [t, open, close, high, low] = c;
  const nums = [t, open, close, high, low];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n)) || close <= 0) return null;
  return { t, open, close, high, low };
}

function connect() {
  if (!running) return;
  const socket = new WebSocket(URL);
  ws = socket;
  const channels = new Map<number, CoinKey | LegKey>();

  socket.onopen = () => {
    lastMessageAt = Date.now();
    for (const k of FEED_KEYS) {
      socket.send(JSON.stringify({ event: "subscribe", channel: "candles", key: `trade:1m:${SYMBOL[k]}` }));
    }
  };

  socket.onmessage = (ev) => {
    lastMessageAt = Date.now();
    let d: unknown;
    try {
      d = JSON.parse(ev.data as string);
    } catch {
      return;
    }
    if (!Array.isArray(d)) {
      const e = d as { event?: string; key?: string; chanId?: number; code?: number };
      if (e.event === "subscribed" && typeof e.chanId === "number" && typeof e.key === "string") {
        const k = FEED_KEYS.find((x) => e.key === `trade:1m:${SYMBOL[x]}`);
        if (k) channels.set(e.chanId, k);
      } else if (e.event === "info" && e.code === 20051) {
        socket.close(); // Bitfinex asks clients to reconnect
      }
      return;
    }
    const key = channels.get(d[0]);
    const payload = d[1];
    if (!key || payload === "hb" || !Array.isArray(payload)) return;

    if (Array.isArray(payload[0])) {
      // first message: a snapshot of recent candles, newest first
      const candles = payload.map(parseCandle).filter((c): c is Candle => c !== null).reverse().slice(-KEEP);
      if (candles.length === 0) return;
      attempt = 0;
      set({ status: "live", candles: { ...state.candles, [key]: candles } });
      return;
    }

    const c = parseCandle(payload);
    const have = state.candles[key];
    if (!c || !have) return;
    const next = have.slice();
    const last = next[next.length - 1];
    if (c.t === last.t) next[next.length - 1] = c;
    else if (c.t > last.t) next.push(c);
    else return;
    set({ status: "live", candles: { ...state.candles, [key]: next.slice(-KEEP) } });
  };

  const lost = () => {
    if (ws !== socket) return;
    ws = null;
    if (!running) return;
    set({ ...state, status: "reconnecting" });
    // wait 3 s, 6 s, 12 s ... up to 30 s (stays well under 20 new connections a minute)
    const wait = Math.min(30_000, 3_000 * 2 ** attempt) + Math.random() * 500;
    attempt += 1;
    retryTimer = setTimeout(connect, wait);
  };
  socket.onclose = lost;
  socket.onerror = () => socket.close();
}

function start() {
  if (running) return;
  running = true;
  attempt = 0;
  connect();
  watchdog = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN && Date.now() - lastMessageAt > SILENT_MS) ws.close();
  }, 5_000);
}

function stop() {
  running = false;
  clearTimeout(retryTimer);
  clearInterval(watchdog);
  const w = ws;
  ws = null;
  w?.close();
  state = { ...state, status: "connecting" };
}

function subscribe(listener: () => void) {
  clearTimeout(stopTimer);
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopTimer = setTimeout(stop, STOP_DELAY_MS);
  };
}

/** Live Bitfinex data for all three markets (one shared connection). */
export function usePriceFeed(): FeedState {
  return React.useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

/** The price shown for a market everywhere on the page: the last trade. */
export function lastPrice(candles: Candle[] | null): number | null {
  return candles && candles.length ? candles[candles.length - 1].close : null;
}

export type Point = readonly [timeMs: number, price: number];
const HOUR_MS = 3_600_000;

/**
 * The last hour of a market as (time, price) points, oldest first. Each finished minute counts at its
 * last trade; the newest point is "now" at the live price, so the line ends exactly on the number shown.
 * Minutes with no trade have no candle and are simply not drawn.
 */
export function hourPoints(candles: Candle[] | null, nowMs: number): Point[] | null {
  if (!candles || candles.length === 0) return null;
  const from = nowMs - HOUR_MS;
  const pts: Point[] = [];
  for (const c of candles) {
    const at = Math.min(c.t + 59_999, nowMs);
    if (at >= from && at < nowMs) pts.push([at, c.close]);
  }
  pts.push([nowMs, candles[candles.length - 1].close]);
  return pts.length >= 2 ? pts : null;
}

export const HOUR = HOUR_MS;
