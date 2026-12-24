import { AHEAD_TAG, formatChange, hourChange, lead, OVER_LAST_HOUR } from "@/lib/coin-vs-coin";
import { waitingLine, type Waiting } from "@/lib/hot-round";
import type { Market } from "@/lib/markets";
import type { Point } from "@/lib/price-feed";
import { CAPTION, CARD_TITLE } from "@/lib/text-styles";
import { cn } from "@/lib/utils";

import { ChartIcon, FlameIcon } from "./market-card";

/**
 * One Coin vs Coin market as a face-off: two panels side by side, the first coin on the left and the second on the right, each
 * with its price change over the last hour (from the same last-hour points as the coin cards' lines), a small round "vs" between
 * them, and one centered line under them ("BTC leads by 0.43% over the last hour"). The panel of the coin that is ahead gets a
 * lime outline, a faint lime tint and an "Ahead" tag; the other is dimmed. The numbers stay white. Tapping it picks the market in
 * the call panel. No ratio and no title: the two coins say what it is.
 *
 * The cards share a row on a laptop (lib/matchup-row.ts), so this has to work full width, at half and at a third, and on a phone
 * (panels still side by side): the numbers size themselves to the card's own width (a container query), not the screen's.
 */
export function MatchupCard({
  market,
  a,
  b,
  pointsA,
  pointsB,
  feedFailed,
  selected,
  onSelect,
  onOpenChart,
  waiting,
  index,
}: {
  market: Market;
  /** The two coins, as named on the page: "ETH", "BTC" (the first one is UP on the chain) */
  a: string;
  b: string;
  /** Each coin's last hour as (time, price) points, the same data as its card's line; null until it has arrived */
  pointsA: Point[] | null;
  pointsB: Point[] | null;
  /** True when no price has ever arrived and the connection is down */
  feedFailed: boolean;
  selected: boolean;
  onSelect: () => void;
  /** Opens the full chart in a sheet */
  onOpenChart: () => void;
  /** The round taking calls now has calls on one side only (lib/hot-round.ts); null otherwise */
  waiting: Waiting | null;
  index: number;
}) {
  const changeA = hourChange(pointsA);
  const changeB = hourChange(pointsB);
  const both = changeA !== null && changeB !== null;
  const missing = feedFailed ? "unavailable" : "…";
  const { leader, gap } = both ? lead(a, b, changeA, changeB) : { leader: null, gap: "" };

  const panel = (coin: string, change: number | null) => {
    const ahead = leader === coin;
    const behind = leader !== null && !ahead;
    return (
      <span
        data-testid={`panel-${coin}`}
        data-ahead={ahead || undefined}
        className={cn(
          "flex min-w-0 flex-col rounded-xl border px-2.5 py-2.5 transition-[opacity,border-color,background-color] duration-300 @[360px]:px-4 @[360px]:py-3.5",
          ahead ? "border-up bg-up/10" : "border-border bg-muted/20",
          behind && "opacity-50",
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={CARD_TITLE}>{coin}</span>
          {ahead ? (
            <span data-testid="ahead-tag" className="rounded-full bg-up px-1.5 py-[3px] text-[9px] font-bold uppercase leading-none tracking-[0.06em] text-[oklch(0.24_0.06_135)] @[360px]:text-[10px]">
              {AHEAD_TAG}
            </span>
          ) : null}
        </span>
        <span className="mt-2 block truncate font-mono text-[22px] font-semibold leading-none tracking-[-0.04em] text-foreground tabular-nums @[360px]:mt-3 @[360px]:text-[30px] @[720px]:text-[36px]">
          {change !== null ? formatChange(change) : <span className={cn(CAPTION, "tracking-normal")}>{missing}</span>}
        </span>
      </span>
    );
  };

  return (
    <div className="relative flex min-w-0">
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${market.pair}, select`}
        onClick={onSelect}
        style={{ animationDelay: `${index * 70}ms` }}
        className={cn(
          "kairo-rise flex w-full min-w-0 flex-col rounded-2xl border bg-card p-2.5 text-left text-card-foreground transition-[border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:rounded-[26px] lg:p-4",
          selected ? "border-up shadow-[0_0_28px_-6px_var(--color-up)]" : "border-border hover:border-foreground/25",
        )}
      >
        {/* calls waiting on one side only: the flame and its line, above the panels */}
        {waiting ? (
          <span className="mb-2 flex items-center gap-1.5">
            <span data-testid="hot-flame" title={`Calls are waiting on ${waiting.side} only`} className="text-[oklch(0.75_0.18_55)] motion-safe:animate-pulse">
              <FlameIcon />
              <span className="sr-only">{`Calls are waiting on ${waiting.side} only`}</span>
            </span>
            <span data-testid="hot-line" className="text-[10px] font-semibold leading-tight text-[oklch(0.75_0.18_55)] lg:text-[12px]">
              {waitingLine(waiting, market.sides)}
            </span>
          </span>
        ) : null}

        {/* the face-off: two panels and the "vs" circle between them */}
        <span className="@container block w-full">
          <span className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 @[360px]:gap-3">
            {panel(a, changeA)}
            <span aria-hidden className="grid size-6 place-items-center rounded-full border border-border bg-card text-[10px] font-semibold leading-none text-muted-foreground @[360px]:size-8 @[360px]:text-[12px]">
              vs
            </span>
            {panel(b, changeB)}
          </span>
        </span>

        {/* one centered line; mt-auto keeps it at the bottom when a row of cards is taller. px: room for the chart button */}
        <span data-testid="lead-line" className={cn(CAPTION, "mt-auto block px-7 pt-2.5 text-center text-[12px] lg:pt-3")}>
          {!both ? (
            missing
          ) : leader ? (
            <>
              {leader} leads by <span className="font-semibold text-up">{gap}</span> {OVER_LAST_HOUR}
            </>
          ) : (
            `Level ${OVER_LAST_HOUR}`
          )}
        </span>
      </button>

      {/* the full chart, bottom right, beside the centered line (a sibling of the card button, because buttons cannot nest) */}
      {selected ? (
        <button
          type="button"
          onClick={onOpenChart}
          aria-label={`Open the full ${market.pair} chart`}
          className="absolute bottom-1.5 right-1.5 grid size-7 place-items-center rounded-full border border-border bg-background/70 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:bottom-2.5 lg:right-3"
        >
          <ChartIcon />
        </button>
      ) : null}
    </div>
  );
}
