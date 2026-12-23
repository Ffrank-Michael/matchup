"use client";

import Link from "next/link";

import { shortDay } from "@/lib/event-title";
import { previewHref } from "@/lib/market-links";
import { formatUsd } from "@/lib/markets";
import { usePreviews } from "@/lib/use-previews";
import { cn } from "@/lib/utils";

import { ListNote } from "./market-row";
import { Picture } from "./picture";

/** The "Opening soon" cards: links to a page about each market, nothing else. */
export function PreviewCards({ where }: { where: "real-world" | "local" }) {
  const { previews, priceOf } = usePreviews();
  const cards = previews?.filter((p) => p.where === where);
  if (!cards) return <ListNote>Loading</ListNote>;
  return (
    <ul data-testid="previews" className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", cards.length % 3 === 0 && "lg:grid-cols-3")}>
      {cards.map((p) => {
        const price = p.coin ? priceOf(p.coin) : null;
        return (
          // the last of an odd number fills its row, so no card stands alone beside empty space
          <li key={p.key} className={cn("flex", cards.length % 3 === 0 ? "sm:max-lg:odd:last:col-span-2" : "sm:odd:last:col-span-2")}>
            <Link
              href={previewHref(p.key)}
              data-testid={`preview-${p.key}`}
              className="flex w-full gap-3.5 rounded-[22px] border border-dashed border-border bg-card p-4 transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Picture arts={[p.art]} className="size-[60px]" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] font-semibold leading-snug tracking-[-0.01em]">{p.title(shortDay(p.resultTime))}</span>
                <span className="mt-1 text-[12px] text-muted-foreground">
                  {[p.topic, p.country, price === null ? null : `Now ${formatUsd(price)}`].filter(Boolean).join(" · ")}
                </span>
                <span className="mt-auto pt-3 text-[12px] font-semibold text-foreground">Opening soon</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
