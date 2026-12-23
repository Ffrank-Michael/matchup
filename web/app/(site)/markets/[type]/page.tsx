import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ListNote } from "@/components/kairo/market-row";
import { TypePage } from "@/components/kairo/type-page";
import { typeOf, TYPES } from "@/lib/market-links";

export const generateStaticParams = () => TYPES.map((t) => ({ type: t.key }));

export async function generateMetadata({ params }: PageProps<"/markets/[type]">): Promise<Metadata> {
  const type = typeOf((await params).type);
  return { title: `${type?.label ?? "Markets"} | Matchup`, description: type?.how };
}

export default function MarketsOfOneType({ params }: PageProps<"/markets/[type]">) {
  return (
    <Suspense fallback={<main><ListNote>Loading</ListNote></main>}>
      <Markets params={params} />
    </Suspense>
  );
}

async function Markets({ params }: Pick<PageProps<"/markets/[type]">, "params">) {
  const type = typeOf((await params).type);
  if (!type) notFound();
  return <TypePage key={type.key} type={type.key} />;
}
