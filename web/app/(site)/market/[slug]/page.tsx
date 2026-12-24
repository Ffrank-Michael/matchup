import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EventPage } from "@/components/kairo/event-page";
import { ListNote } from "@/components/kairo/list";
import { eventFromSlug } from "@/lib/market-links";
import { NETWORK } from "@/onchain/env";
import { EVENT_ADDRESSES } from "@/onchain/eventAddresses";

export const metadata: Metadata = { title: "Market | Matchup" };

/** One Real World or Local market. The address is read inside Suspense, so moving to a market shows the page at once. */
export default function MarketPage({ params }: PageProps<"/market/[slug]">) {
  return (
    <Suspense fallback={<main><ListNote>Loading</ListNote></main>}>
      <Market params={params} />
    </Suspense>
  );
}

async function Market({ params }: Pick<PageProps<"/market/[slug]">, "params">) {
  const id = eventFromSlug((await params).slug);
  if (id === null || !EVENT_ADDRESSES[NETWORK]) notFound();
  // the key makes every market start fresh: no side or amount is carried from one market to another
  return <EventPage key={id} id={id} />;
}
