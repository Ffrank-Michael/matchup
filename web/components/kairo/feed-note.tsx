"use client";

import { COINS } from "@/lib/markets";
import { usePriceFeed } from "@/lib/price-feed";

/** In the footer, only while the live prices are being reconnected and older ones are still shown. */
export function FeedNote() {
  const feed = usePriceFeed();
  return feed.status === "reconnecting" && COINS.some((c) => feed.candles[c.key] !== null) ? "Connection lost just now, showing the last prices while it reconnects. " : null;
}
