import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EventPage } from "@/components/kairo/event-page";
import { ListNote } from "@/components/kairo/market-row";
import { RoundPage } from "@/components/kairo/round-page";
import { marketSlug, readSlug } from "@/lib/market-links";
import { roundPageTitle } from "@/lib/market-titles";
import { MARKETS } from "@/lib/markets";
import { NETWORK } from "@/onchain/env";
import { EVENT_ADDRESSES } from "@/onchain/eventAddresses";

/** The coin markets are drawn when the site is built. Real World and Local markets are made later, so theirs are drawn when first opened. */
export const generateStaticParams = () => MARKETS.map((m) => ({ slug: marketSlug(m) }));

export async function generateMetadata({ params }: PageProps<"/market/[slug]">): Promise<Metadata> {
  const target = readSlug((await params).slug, MARKETS);
  return { title: `${target?.kind === "round" ? roundPageTitle(target.market) : "Market"} | Matchup` };
}

/** The address is read inside Suspense, so moving to a market shows the page at once. */
export default function MarketPage({ params }: PageProps<"/market/[slug]">) {
  return (
    <Suspense fallback={<main><ListNote>Loading</ListNote></main>}>
      <Market params={params} />
    </Suspense>
  );
}

async function Market({ params }: Pick<PageProps<"/market/[slug]">, "params">) {
  const target = readSlug((await params).slug, MARKETS);
  if (!target || (target.kind === "event" && !EVENT_ADDRESSES[NETWORK])) notFound();
  // the key makes every market start fresh: no side or amount is carried from one market to another
  return target.kind === "round" ? <RoundPage key={target.market.id} marketId={target.market.id} /> : <EventPage key={`event-${target.id}`} id={target.id} />;
}
