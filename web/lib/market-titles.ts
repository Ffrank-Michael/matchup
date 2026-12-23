// The short titles of the coin markets, used on every list and page. No React and no network.
type MarketLike = { kind: "coin" | "ratio"; key: string; pair: string; roundSeconds: number };

const NAMES: Record<string, string> = { BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", HYPE: "Hyperliquid" };
export const coinName = (key: string) => NAMES[key] ?? key;

const PICTURES: Record<string, string> = { BTC: "bitcoin", ETH: "ethereum", SOL: "solana" };
/** The picture of a coin in public/art, or null when there is none (its short name is shown instead). */
export const coinArt = (key: string): string | null => PICTURES[key] ?? null;

/** "5 min", "1 hour" */
const length = (s: number) => (s % 3600 === 0 ? (s === 3600 ? "1 hour" : `${s / 3600} hours`) : `${Math.round(s / 60)} min`);

/** "Bitcoin up or down?" / "ETH or BTC: which does better?" */
export const roundTitle = (m: MarketLike) => (m.kind === "ratio" ? `${m.pair.replace("/", " or ")}: which does better?` : `${coinName(m.key)} up or down?`);
/** With the round length, for a browser tab: "Bitcoin up or down? 5 min rounds" */
export const roundPageTitle = (m: MarketLike) => `${roundTitle(m)} ${length(m.roundSeconds)} rounds`;
/** The full question at the top of the page */
export const roundQuestion = (m: MarketLike) =>
  m.kind === "ratio"
    ? `Which does better in the next ${length(m.roundSeconds)}, ${m.pair.replace("/", " or ")}?`
    : `Will ${coinName(m.key)} go up or down in the next ${length(m.roundSeconds)}?`;
