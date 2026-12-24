// The addresses of the site, the four tabs, and where the old addresses go. No React and no network, so it can be tested.
//   /                        Up or Down, the home page
//   /?tab=coin-vs-coin       the other tabs: coin-vs-coin, real-world, local
//   /?market=3&round=42      a shared round: its tab, with that market in the call panel
//   /market/event-5          one Real World or Local market (the number in the EventMarket contract)
//   /preview/bitcoin         a market that is not open yet (lib/previews.ts)

export type TabKey = "up-or-down" | "coin-vs-coin" | "real-world" | "local";
export const TABS: readonly { key: TabKey; label: string }[] = [
  { key: "up-or-down", label: "Up or Down" },
  { key: "coin-vs-coin", label: "Coin vs Coin" },
  { key: "real-world", label: "Real World" },
  { key: "local", label: "Local" },
];
export const tabLabel = (key: TabKey) => TABS.find((t) => t.key === key)!.label;
export const tabHref = (key: TabKey) => (key === "up-or-down" ? "/" : `/?tab=${key}`);

type MarketLike = { id: number; kind: "coin" | "ratio"; key: string; pair: string; roundSeconds: number };
/** The home page with this market in the call panel */
export const marketHref = (m: { id: number }) => `/?market=${m.id}`;
export const eventHref = (id: number, side?: "YES" | "NO") => `/market/event-${id}${side ? `?side=${side.toLowerCase()}` : ""}`;
export const previewHref = (key: string) => `/preview/${key}`;

/** The coin market an address names (?market=3), or null. */
export function marketFromSearch<M extends MarketLike>(search: string, markets: readonly M[]): M | null {
  const id = new URLSearchParams(search).get("market");
  return id !== null && /^\d{1,6}$/.test(id) ? (markets.find((m) => m.id === Number(id)) ?? null) : null;
}

/** The tab an address opens. ?tab= wins; a coin market opens the tab it is in; anything else opens Up or Down. */
export function tabFromSearch(search: string, markets: readonly MarketLike[]): TabKey {
  const asked = new URLSearchParams(search).get("tab");
  if (asked !== null) return TABS.find((t) => t.key === asked)?.key ?? "up-or-down";
  return marketFromSearch(search, markets)?.kind === "ratio" ? "coin-vs-coin" : "up-or-down";
}

/** Which tab an arrow key, Home or End moves to (null: another key). */
export function tabForKey(key: string, current: TabKey): TabKey | null {
  const i = TABS.findIndex((t) => t.key === current);
  const to = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 }[key];
  return to === undefined ? null : TABS[to].key;
}

/** The number in "event-5", or null when the address is no such market. */
export function eventFromSlug(slug: string): number | null {
  const m = /^event-(0|[1-9]\d{0,5})$/.exec(slug);
  return m ? Number(m[1]) : null;
}

/** The side in the address (?side=yes), if it is one of `names`. Only a choice: nothing is called until the visitor confirms. */
export function sideFromSearch<S extends string>(search: string, names: readonly S[]): S | null {
  const asked = new URLSearchParams(search).get("side")?.toUpperCase();
  return names.find((n) => n === asked) ?? null;
}

const frame = (s: number) => (s % 3600 === 0 ? `${s / 3600}h` : `${Math.round(s / 60)}m`);
/** The name a coin market had when each one had its own page: "btc-5m", "eth-vs-btc-1h" */
export const oldSlug = (m: MarketLike) => `${(m.kind === "ratio" ? m.pair.replace("/", "-vs-") : m.key).toLowerCase()}-${frame(m.roundSeconds)}`;

/**
 * For next.config.ts: the pages for one type and for one coin market are gone, their addresses open the right tab. Next.js keeps the
 * rest of the address (?round=42). Not permanent, so a browser never remembers them.
 */
export function oldPageRedirects(markets: readonly MarketLike[]) {
  return [
    ...TABS.map((t) => ({ source: `/markets/${t.key}`, destination: tabHref(t.key), permanent: false })),
    ...markets.map((m) => ({ source: `/market/${oldSlug(m)}`, destination: marketHref(m), permanent: false })),
  ];
}
