"use client";

import { lastPrice, usePriceFeed } from "@/lib/price-feed";
import { previewByKey, previewsNow, type Preview, type Prices } from "@/lib/previews";
import { useNowSeconds } from "@/lib/use-now";

type Coin = "BTC" | "ETH" | "SOL";
const COINS: readonly Coin[] = ["BTC", "ETH", "SOL"];

// The first live price of a visit makes that coin's target, so a question does not change while someone reads it, and its card and
// its page always say the same.
const first: Partial<Record<Coin, number>> = {};

/** The "Opening soon" previews, from today's date and the live prices. null until both are known (or the prices cannot be reached). */
export function usePreviews(): { previews: Preview[] | null; byKey: (key: string) => Preview | null | undefined; priceOf: (coin: Coin) => number | null } {
  const now = useNowSeconds();
  const feed = usePriceFeed();
  const priceOf = (coin: Coin) => lastPrice(feed.candles[coin]);
  const prices: Prices = {};
  for (const c of COINS) prices[c] = first[c] ??= priceOf(c) ?? undefined;
  const ready = COINS.every((c) => prices[c]) || feed.status === "reconnecting";
  return {
    previews: now === null || !ready ? null : previewsNow(now, prices),
    // undefined: still loading; null: its day has passed
    byKey: (key) => (now === null ? undefined : (previewByKey(key, now, prices) ?? (ready ? null : undefined))),
    priceOf,
  };
}
