// "Closing soon" on the home page: every type of market in one list, the one that closes first on top. No React and no network.

/** "04:31", "5h 12m" or "5d 3h": how long is left. */
export function timeLeft(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  if (s < 3600) return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ${two(Math.floor((s % 3600) / 60))}m`;
  return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
}

/** The same in words, for a screen reader. */
export function timeLeftWords(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const n = (v: number, word: string) => `${v} ${word}${v === 1 ? "" : "s"}`;
  if (s < 60) return "less than a minute";
  if (s < 3600) return n(Math.floor(s / 60), "minute");
  if (s < 86_400) return n(Math.floor(s / 3600), "hour");
  return n(Math.floor(s / 86_400), "day");
}

type Closing = { key: string; subject: string; closesAt: number };

/**
 * Soonest first, without closed ones, and each subject once: Bitcoin has four round lengths, and only the round that closes next is
 * listed (the others are one tap away on its page). On a tie the order given wins, so rows do not jump about.
 */
export function closingSoon<T extends Closing>(rows: readonly T[], nowSec: number): T[] {
  const seen = new Set<string>();
  return rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => row.closesAt > nowSec)
    .sort((a, b) => a.row.closesAt - b.row.closesAt || a.i - b.i)
    .filter(({ row }) => !seen.has(row.subject) && seen.add(row.subject))
    .map(({ row }) => row);
}
