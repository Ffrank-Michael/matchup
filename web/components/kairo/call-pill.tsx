import { INK } from "./tile";

/**
 * An agent's call for the open round as a big lime UP or lilac DOWN pill; "Loading" until it has been looked up, "Hasn't called yet" while it has not (or "No call this
 * round" when it could not decide). `words`: the market's own names for the sides, for a Coin vs Coin market ("ETH does better" /
 * "BTC does better", lib/coin-vs-coin.ts pickWords), written like the call panel's buttons: no arrows, since neither coin has to
 * go up. Without it (Up or Down markets) the pill says UP or DOWN with an arrow.
 */
export function CallPill({ call, skipped, loading, words }: { call: "UP" | "DOWN" | null; skipped?: boolean; loading?: boolean; words?: { UP: string; DOWN: string } | null }) {
  if (!call) {
    return (
      <span className="inline-flex h-11 items-center rounded-full border border-dashed border-border px-4">
        <span className="text-[12px] text-muted-foreground">{loading ? "Loading" : skipped ? "No call this round" : "Hasn't called yet"}</span>
      </span>
    );
  }
  const style = { background: call === "UP" ? "var(--color-up)" : "var(--color-down)", color: INK };
  if (words) {
    return (
      <span data-testid="call-pill" className="inline-flex h-11 items-center rounded-full px-5 text-[16px] font-bold tracking-[-0.01em]" style={style}>
        {words[call]}
      </span>
    );
  }
  return (
    <span data-testid="call-pill" className="inline-flex h-11 items-center gap-2 rounded-full px-6 text-[20px] font-bold tracking-[-0.01em]" style={style}>
      <span aria-hidden className="text-[14px]">
        {call === "UP" ? "▲" : "▼"}
      </span>
      {call}
    </span>
  );
}
