// The address of every market page, and where the old addresses go. No React and no network, so it can be tested.
//   /market/btc-5m           Up or Down, one per coin and round length
//   /market/eth-vs-btc-1h    Coin vs Coin
//   /market/event-5          Real World and Local (the number in the EventMarket contract)
//   /preview/bitcoin         a market that is not open yet (lib/previews.ts)
//   /markets/real-world      every market of one type

export type TypeKey = "up-or-down" | "coin-vs-coin" | "real-world" | "local";
export const TYPES: readonly { key: TypeKey; label: string; how: string }[] = [
  { key: "up-or-down", label: "Up or Down", how: "Will the price end the round higher or lower?" },
  { key: "coin-vs-coin", label: "Coin vs Coin", how: "Two coins, one hour. Which one does better?" },
  { key: "real-world", label: "Real World", how: "Yes or no on prices, AI, the economy and news." },
  { key: "local", label: "Local", how: "Yes or no on what happens in one country." },
];
export const typeOf = (key: string) => TYPES.find((t) => t.key === key) ?? null;
export const typeHref = (key: TypeKey) => `/markets/${key}`;

type MarketLike = { id: number; kind: "coin" | "ratio"; key: string; pair: string; roundSeconds: number };

const frame = (s: number) => (s % 3600 === 0 ? `${s / 3600}h` : `${Math.round(s / 60)}m`);
export const marketSlug = (m: MarketLike) => `${(m.kind === "ratio" ? m.pair.replace("/", "-vs-") : m.key).toLowerCase()}-${frame(m.roundSeconds)}`;
/** `side` opens the page with that side picked (nothing is called until the visitor confirms). */
export const marketHref = (m: MarketLike, side?: "UP" | "DOWN") => `/market/${marketSlug(m)}${side ? `?side=${side.toLowerCase()}` : ""}`;
export const eventHref = (id: number, side?: "YES" | "NO") => `/market/event-${id}${side ? `?side=${side.toLowerCase()}` : ""}`;
export const previewHref = (key: string) => `/preview/${key}`;

export type Target<M> = { kind: "round"; market: M } | { kind: "event"; id: number };
/** What a market address points to, or null when there is no such market. */
export function readSlug<M extends MarketLike>(slug: string, markets: readonly M[]): Target<M> | null {
  const event = /^event-(0|[1-9]\d{0,5})$/.exec(slug);
  if (event) return { kind: "event", id: Number(event[1]) };
  const market = markets.find((m) => marketSlug(m) === slug);
  return market ? { kind: "round", market } : null;
}

/** The side in the address (?side=up), if it is one of `names`. */
export function sideFromSearch<S extends string>(search: string, names: readonly S[]): S | null {
  const asked = new URLSearchParams(search).get("side")?.toUpperCase();
  return names.find((n) => n === asked) ?? null;
}

/**
 * The old addresses, for next.config.ts: /?tab=real-world, and a shared round /?market=3&round=42. An unknown tab or market, or a
 * round that is not a number, is not redirected: it opens the home page. Not permanent, so a browser never remembers them.
 */
export function oldLinkRedirects(markets: readonly MarketLike[]) {
  const query = (key: string, value: string) => ({ type: "query" as const, key, value });
  return [
    ...TYPES.map((t) => ({ source: "/", has: [query("tab", t.key)], destination: typeHref(t.key), permanent: false })),
    ...markets.map((m) => ({ source: "/", has: [query("market", String(m.id)), query("round", "(?<r>\\d{1,12})")], destination: `${marketHref(m)}?round=:r`, permanent: false })),
  ];
}
