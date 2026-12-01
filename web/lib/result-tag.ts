// The one result tag on a finished row of Your calls: "Won +$0.49", "Lost -$0.50" or "Refunded", with its colours. Plain values so
// the wording test (lib/site-wording.test.ts) can check them. Colours are for the site's dark background.

export type ResultKind = "won" | "lost" | "refunded";

/** "Won +$0.49" / "Lost -$0.50" / "Refunded". `amount` is already written as dollars ("$0.49"), or null when there is no sum. */
export function resultTagText(kind: ResultKind, amount: string | null): string {
  if (kind === "refunded") return "Refunded";
  if (kind === "won") return amount ? `Won +${amount}` : "Won";
  return amount ? `Lost -${amount}` : "Lost";
}

/** Text and background of each tag: the win colour, a warm coral for a loss, a neutral grey for a refund. */
export const RESULT_TAG_COLOURS: Record<ResultKind, { color: string; background: string; border: string }> = {
  won: { color: "var(--color-up)", background: "oklch(0.89 0.2 128 / 0.14)", border: "oklch(0.89 0.2 128 / 0.45)" },
  lost: { color: "oklch(0.76 0.15 30)", background: "oklch(0.7 0.17 30 / 0.14)", border: "oklch(0.7 0.17 30 / 0.5)" },
  refunded: { color: "var(--color-foreground)", background: "var(--color-muted)", border: "var(--color-border)" },
};

/** The call pill on a result row: neutral, so it never looks like a win or a loss (Coin vs Coin). */
export const NEUTRAL_PILL = { background: "var(--color-muted)", color: "var(--color-foreground)", border: "1px solid var(--color-border)" } as const;
