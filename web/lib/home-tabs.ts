// The four tabs at the top of the home page, and how the open one is kept in the address (?tab=real-world), so a link opens the
// same tab and the back button works. No React and no network, so it can be tested.

export type TabKey = "up-or-down" | "coin-vs-coin" | "real-world" | "local";
export type Tab = { key: TabKey; label: string };

const ARENA_TABS: readonly Tab[] = [
  { key: "up-or-down", label: "Up or Down" },
  { key: "coin-vs-coin", label: "Coin vs Coin" },
];
const EVENT_TABS: readonly Tab[] = [
  { key: "real-world", label: "Real World" },
  { key: "local", label: "Local" },
];

/** Real World and Local only exist where the EventMarket contract does (not on mainnet yet: onchain/eventAddresses.ts). */
export function tabsFor(eventContract: string | null): readonly Tab[] {
  return eventContract ? [...ARENA_TABS, ...EVENT_TABS] : ARENA_TABS;
}

/**
 * The tab an address opens. ?tab= wins; a shared round (?market=3&round=42) opens the tab its market is in; anything else, and a
 * tab that does not exist here, opens Up or Down.
 */
export function tabFromSearch(search: string, tabs: readonly Tab[], ratioMarketIds: readonly number[]): TabKey {
  const q = new URLSearchParams(search);
  const asked = tabs.find((t) => t.key === q.get("tab"));
  if (asked) return asked.key;
  const market = q.get("market");
  if (!q.has("tab") && market !== null && /^\d+$/.test(market) && ratioMarketIds.includes(Number(market))) return "coin-vs-coin";
  return "up-or-down";
}

export const tabUrl = (key: TabKey) => `/?tab=${key}`;

/** Which tab an arrow key, Home or End moves to (null: another key). */
export function tabForKey(key: string, current: TabKey, tabs: readonly Tab[]): TabKey | null {
  const i = tabs.findIndex((t) => t.key === current);
  const to = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[key];
  return to === undefined ? null : tabs[to].key;
}
