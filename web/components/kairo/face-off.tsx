import { AHEAD_TAG, formatChange, hourChange, lead, OVER_LAST_HOUR } from "@/lib/coin-vs-coin";
import type { Point } from "@/lib/price-feed";
import { CAPTION, CARD_TITLE } from "@/lib/text-styles";
import { cn } from "@/lib/utils";

/**
 * The picture of a Coin vs Coin market: two panels side by side, each coin with its price change over the last hour, a small round "vs"
 * between them, and one centred line under them ("BTC leads by 0.43% over the last hour"). The panel of the coin that is ahead gets a
 * lime outline, a faint lime tint and an "Ahead" tag; the other is dimmed. The numbers stay white. No ratio: the two coins say it.
 */
export function FaceOff({ a, b, pointsA, pointsB, feedFailed }: { a: string; b: string; pointsA: Point[] | null; pointsB: Point[] | null; feedFailed: boolean }) {
  const changeA = hourChange(pointsA);
  const changeB = hourChange(pointsB);
  const both = changeA !== null && changeB !== null;
  const missing = feedFailed ? "unavailable" : "Loading";
  const { leader, gap } = both ? lead(a, b, changeA, changeB) : { leader: null, gap: "" };

  const panel = (coin: string, change: number | null) => {
    const ahead = leader === coin;
    const behind = leader !== null && !ahead;
    return (
      <div
        data-testid={`panel-${coin}`}
        data-ahead={ahead || undefined}
        className={cn("flex min-w-0 flex-col rounded-2xl border px-3 py-3 transition-[opacity,border-color,background-color] duration-300 sm:px-4 sm:py-3.5", ahead ? "border-up bg-up/10" : "border-border bg-muted/20", behind && "opacity-60")}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={CARD_TITLE}>{coin}</span>
          {ahead ? (
            <span data-testid="ahead-tag" className="rounded-full bg-up px-1.5 py-[3px] text-[10px] font-bold uppercase leading-none tracking-[0.06em] text-[oklch(0.24_0.06_135)]">
              {AHEAD_TAG}
            </span>
          ) : null}
        </span>
        <span className="mt-2 block truncate font-mono text-[24px] font-semibold leading-none tracking-[-0.04em] text-foreground tabular-nums sm:text-[32px]">
          {change !== null ? formatChange(change) : <span className={cn(CAPTION, "tracking-normal")}>{missing}</span>}
        </span>
      </div>
    );
  };

  return (
    <div data-testid="face-off">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
        {panel(a, changeA)}
        <span aria-hidden className="grid size-8 place-items-center rounded-full border border-border bg-card text-[12px] font-semibold leading-none text-muted-foreground">
          vs
        </span>
        {panel(b, changeB)}
      </div>
      <p data-testid="lead-line" className={cn(CAPTION, "pt-2.5 text-center text-[12px]")}>
        {!both ? (
          missing
        ) : leader ? (
          <>
            {leader} leads by <span className="font-semibold text-up">{gap}</span> {OVER_LAST_HOUR}
          </>
        ) : (
          `Level ${OVER_LAST_HOUR}`
        )}
      </p>
    </div>
  );
}
