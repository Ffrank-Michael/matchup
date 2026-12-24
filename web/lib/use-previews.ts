"use client";

import * as React from "react";

import { COINS, type CoinKey } from "@/lib/market-list";
import { lastPrice, usePriceFeed } from "@/lib/price-feed";
import { listedPreview, previewByKey, previewsNow, type Preview, type PriceKey, type Prices } from "@/lib/previews";
import { useNowSeconds } from "@/lib/use-now";

// The first price of a visit makes that coin's target, so a question does not change while someone reads it, and its card and its page
// always say the same.
const first: Partial<Record<PriceKey, number>> = {};

// Chainlink's prices, read once per visit. A small store of its own, because the preview pages have no wallet code around them.
type Read = { state: "waiting" | "done" | "failed"; prices: Prices };
const WAITING: Read = { state: "waiting", prices: {} };
let read = WAITING;
let asked = false;
const listeners = new Set<() => void>();
async function ask() {
  try {
    const res = await fetch("/api/market-prices", { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(String(res.status));
    read = { state: "done", prices: (await res.json()) as Prices };
  } catch {
    read = { state: "failed", prices: {} };
  }
  listeners.forEach((l) => l());
}
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!asked) {
    asked = true;
    void ask();
  }
  return () => void listeners.delete(onChange);
}

/**
 * The "Opening soon" markets, from today's date and the live prices. `previews` is null until both are known. The prices are
 * Chainlink's own; if they cannot be reached, BTC, ETH and SOL use the site's live price and the others are left out.
 */
export function usePreviews(): { previews: Preview[] | null; byKey: (key: string) => Preview | null | undefined; priceOf: (coin: CoinKey) => number | null } {
  const now = useNowSeconds();
  const feed = usePriceFeed();
  const chainlink = React.useSyncExternalStore(subscribe, () => read, () => WAITING);
  const live = (coin: CoinKey) => (coin === "BTC" || coin === "ETH" || coin === "SOL" ? lastPrice(feed.candles[coin]) : null);
  const prices: Prices = {};
  for (const { coin } of COINS) prices[coin] = first[coin] ??= chainlink.prices[coin] ?? (chainlink.state === "failed" ? (live(coin) ?? undefined) : undefined);
  for (const key of ["USDC_SUPPLY", "XAG", "EUR", "GBP", "JPY"] as const) prices[key] = first[key] ??= chainlink.prices[key] ?? undefined;
  const ready = chainlink.state !== "waiting";
  return {
    previews: now === null || !ready ? null : previewsNow(now, prices),
    // undefined: still loading; null: it is over. A market with a date needs no price, so its page is there at once.
    byKey: (key) => {
      const listed = listedPreview(key);
      if (listed) return now !== null && listed.closes <= now ? null : listed;
      return now === null ? undefined : (previewByKey(key, now, prices) ?? (ready ? null : undefined));
    },
    priceOf: (coin) => live(coin) ?? prices[coin] ?? null,
  };
}
