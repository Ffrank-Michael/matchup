// How long is left until calls close, for the Real World and Local markets. No React and no network.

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
