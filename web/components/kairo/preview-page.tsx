"use client";

import Link from "next/link";

import { shortDay } from "@/lib/event-title";
import { localDate } from "@/lib/events";
import { tabHref } from "@/lib/market-links";
import { formatUsd } from "@/lib/markets";
import { useHydrated } from "@/lib/use-hydrated";
import { usePreviews } from "@/lib/use-previews";

import { ListNote } from "./list";
import { MarketLayout } from "./market-layout";
import { Picture } from "./picture";
import { PreviewCall } from "./preview-call";
import { RulesTile } from "./rules-tile";
import { SettledTile } from "./settled-tile";
import { Tile } from "./tile";

/** The page of a market that is not open yet. It has no contract, no odds and no wallet: only what will be asked and what decides it. */
export function PreviewPage({ previewKey }: { previewKey: string }) {
  const { byKey, priceOf } = usePreviews();
  const hydrated = useHydrated();
  const p = byKey(previewKey);
  if (p === undefined) return <main><ListNote>Loading</ListNote></main>;
  if (p === null) {
    return (
      <main>
        <ListNote>
          This preview is over. <Link href={tabHref("real-world")} className="font-semibold text-foreground underline underline-offset-2">See what is coming next</Link>
        </ListNote>
      </main>
    );
  }
  const price = p.coin ? priceOf(p.coin) : null;
  return (
    <MarketLayout
      type={p.where}
      art={p.art}
      versus={p.versus}
      tags={[p.topic, p.country, "Opening soon"].filter((t): t is string => t !== null)}
      question={p.title(shortDay(p.resultTime))}
      time={<span>Result {hydrated ? localDate(p.resultTime) : "..."}</span>}
      panel={<PreviewCall names={p.versus?.names ?? ["YES", "NO"]} yes={p.versus?.yes} />}
    >
      <div className="relative">
        <Picture art={p.art} versus={p.versus} className="h-[150px] w-full rounded-[26px] border border-border sm:h-[230px]" />
        {price !== null ? <p className="absolute bottom-3 left-3 rounded-full bg-background/85 px-3.5 py-1.5 font-mono text-[14px] font-semibold tabular-nums">Live price {formatUsd(price)}</p> : null}
      </div>
      <SettledTile sources={p.sources} decides={p.byFeed ? "Chainlink" : null} start={p.start} resultTime={p.resultTime} deadline={p.deadline} />
      <RulesTile
        lines={[p.rule, p.tie, p.trouble, "This is a preview. The final question and rule are fixed when the market opens."].filter((l): l is string => l !== null)}
        exact={<p className="font-semibold text-foreground">{p.question}</p>}
        link={null}
      />
      <Tile title="The agents" index={4}>
        <p className="text-[14px] leading-relaxed text-muted-foreground">No picks yet. Our four agents only call coin rounds for now.</p>
      </Tile>
      <Tile title="Past results" index={5}>
        <p className="text-[14px] text-muted-foreground">None yet. This market is not open.</p>
      </Tile>
    </MarketLayout>
  );
}
