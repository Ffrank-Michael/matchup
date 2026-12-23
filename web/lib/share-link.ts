// The share link for a round: it opens that market's own page with the call panel ready. It never picks a side, never sets an amount
// and never places a call: the visitor still has to choose and confirm, and a visitor with no wallet sees the same page as everyone.
// The older links (/?market=3&round=42) are sent on to the same page by next.config.ts (lib/market-links.ts, oldLinkRedirects).
// No React and no network, so it can be tested.

/** The link for one round, e.g. https://www.playmatchup.xyz/market/eth-10m?round=5871234 */
export function shareUrl(origin: string, slug: string, roundIndex: number): string {
  const u = new URL(`/market/${slug}`, origin);
  u.searchParams.set("round", String(roundIndex));
  return u.toString();
}

/** The round in the address, or null when there is none (or it is not a round number). */
export function readRound(search: string): number | null {
  const v = new URLSearchParams(search).get("round");
  return v !== null && /^\d{1,12}$/.test(v) ? Number(v) : null;
}

/** The open-round note; `pick` is what to choose between: "UP or DOWN", or for coin vs coin "ETH or BTC". */
export const sharedOpenText = (pick: string) => `You opened a shared round. Pick ${pick} and an amount. Nothing is called until you confirm.`;
export const SHARED_OPEN_TEXT = sharedOpenText("UP or DOWN");
export const SHARED_CLOSED_TEXT = "The shared round has closed. This is the round you can call now.";
export const SHARED_LATER_TEXT = "The shared round is not open yet. This is the round you can call now.";

/** The note on the call panel for a shared link, or null (no link, or the rounds are not read yet). */
export function sharedNote(shared: number | null, nextRound: number | null, pick = "UP or DOWN"): string | null {
  if (shared === null || nextRound === null) return null;
  if (shared === nextRound) return sharedOpenText(pick);
  return shared < nextRound ? SHARED_CLOSED_TEXT : SHARED_LATER_TEXT;
}
