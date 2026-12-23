import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ListNote } from "@/components/kairo/market-row";
import { PreviewPage } from "@/components/kairo/preview-page";
import { SiteFrame } from "@/components/kairo/site-frame";
import { isPreviewKey, PREVIEW_KEYS } from "@/lib/previews";
import { NETWORK } from "@/onchain/env";
import { EVENT_ADDRESSES } from "@/onchain/eventAddresses";

export const generateStaticParams = () => PREVIEW_KEYS.map((slug) => ({ slug }));
export const metadata: Metadata = { title: "Opening soon | Matchup" };

/** Outside the (site) folder on purpose: this frame has no wallet button and reads nothing from the chain. */
export default function Preview({ params }: PageProps<"/preview/[slug]">) {
  if (EVENT_ADDRESSES[NETWORK]) notFound(); // where the real markets exist there are no previews
  return (
    <SiteFrame>
      <Suspense fallback={<main><ListNote>Loading</ListNote></main>}>
        <ByAddress params={params} />
      </Suspense>
    </SiteFrame>
  );
}

async function ByAddress({ params }: Pick<PageProps<"/preview/[slug]">, "params">) {
  const { slug } = await params;
  if (!isPreviewKey(slug)) notFound();
  return <PreviewPage key={slug} previewKey={slug} />;
}
