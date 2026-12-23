"use client";

import Link from "next/link";

import { shortDay } from "@/lib/event-title";
import { localDate } from "@/lib/events";
import { typeHref } from "@/lib/market-links";
import { formatUsd } from "@/lib/markets";
import { usePreviews } from "@/lib/use-previews";

import { MarketLayout } from "./market-layout";
import { ListNote } from "./market-row";
import { Picture } from "./picture";
import { PreviewCall } from "./preview-call";
import { RulesTile } from "./rules-tile";
import { Tile } from "./tile";

/** The page of a market that is not open yet. It has no contract, no odds and no wallet: only what will be asked and what decides it. */
export function PreviewPage({ previewKey }: { previewKey: string }) {
  const { byKey, priceOf } = usePreviews();
  const p = byKey(previewKey);
  if (p === undefined) return <main><ListNote>Loading</ListNote></main>;
  if (p === null) {
    return (
      <main>
        <ListNote>
          This preview is over. <Link href={typeHref("real-world")} className="font-semibold text-foreground underline underline-offset-2">See what is coming next</Link>
        </ListNote>
      </main>
    );
  }
  const price = p.coin ? priceOf(p.coin) : null;
  return (
    <MarketLayout
      type={p.where}
      arts={[p.art]}
      tags={[p.topic, p.country, "Opening soon"].filter((t): t is string => t !== null)}
      question={p.title(shortDay(p.resultTime))}
      time={<span>Result {localDate(p.resultTime)}</span>}
      panel={<PreviewCall />}
    >
      <div className="relative">
        <Picture arts={[p.art]} className="h-[150px] w-full rounded-[26px] border border-border sm:h-[230px]" />
        {price !== null ? <p className="absolute bottom-3 left-3 rounded-full bg-background/85 px-3.5 py-1.5 font-mono text-[14px] font-semibold tabular-nums">Live price {formatUsd(price)}</p> : null}
      </div>
      <Tile title="The agents" index={2}>
        <p className="text-[14px] leading-relaxed text-muted-foreground">No picks yet. Our four agents only call coin rounds for now.</p>
      </Tile>
      <RulesTile lines={[`How it will be settled: ${p.settled}`, "This is a preview. The final question and rule are fixed when the market opens."]} exact={<p className="font-semibold text-foreground">{p.question}</p>} link={null} />
      <Tile title="Past results" index={4}>
        <p className="text-[14px] text-muted-foreground">None yet. This market is not open.</p>
      </Tile>
    </MarketLayout>
  );
}
