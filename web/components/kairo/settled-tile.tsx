import type * as React from "react";

import { localDate } from "@/lib/events";
import { useHydrated } from "@/lib/use-hydrated";

import { Tile } from "./tile";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-[120px_minmax(0,1fr)]">
    <dt className="font-semibold text-foreground">{label}</dt>
    <dd className="min-w-0 text-muted-foreground">{children}</dd>
  </div>
);

/** "How this is settled": the source, when it is read, who posts it, the 24 hours to challenge, and what happens without a result. */
export function SettledTile({ sources, decides, testPrice = false, start = null, resultTime, deadline }: {
  sources: readonly { name: string; url: string }[];
  /** Set when a price feed decides: nobody posts the result, so there is nothing to challenge */
  decides: string | null;
  /** Testnet only: Matchup writes the price in that feed by hand */
  testPrice?: boolean;
  /** A market about a price against its own start: when that price is fixed, and what it would be now */
  start?: { at: number; now: string | null } | null;
  resultTime: number;
  deadline: number;
}) {
  const hydrated = useHydrated(); // the times are in the visitor's own clock, which the server does not know
  const time = (sec: number) => (hydrated ? localDate(sec) : "...");
  return (
    <Tile title="How this is settled" index={2}>
      <dl data-testid="settled" className="flex flex-col gap-2.5 text-[14px] leading-relaxed">
        <Row label="Source">
          {sources.length
            ? sources.map((s, i) => (
                <span key={s.url}>
                  {i ? " and " : null}
                  <a href={s.url} target="_blank" rel="noreferrer" className="rounded-md font-semibold text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {s.name}
                    {sources.length > 1 && i ? " (second page)" : null}
                  </a>
                </span>
              ))
            : (decides ?? "The source named in the exact rule.")}
        </Row>
        {start ? (
          <Row label="Starting price">
            Fixed when the market opens, on {time(start.at)}, and shown here.{start.now ? ` Now: ${start.now}.` : null}
          </Row>
        ) : null}
        <Row label="Read at">{time(resultTime)}</Row>
        <Row label="Who posts it">{testPrice ? "Matchup writes the test price, and the contract reads it." : decides ? "Nobody has to: the contract reads the price itself." : "Matchup, with a link to the proof."}</Row>
        <Row label="Challenge">{decides ? "Not needed. The price in the feed is final." : "Anyone who called has 24 hours to challenge the posted result."}</Row>
        <Row label="No result">If no result is posted by {time(deadline)}, everyone gets their full stake back.</Row>
      </dl>
    </Tile>
  );
}
