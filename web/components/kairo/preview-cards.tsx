"use client";

import Link from "next/link";
import * as React from "react";

import { shortDay } from "@/lib/event-title";
import { previewHref } from "@/lib/market-links";
import { formatUsd } from "@/lib/markets";
import { groupOf, WORLD_TOPICS } from "@/lib/previews";
import { usePreviews } from "@/lib/use-previews";

import { Choices } from "./choices";
import { ListNote } from "./list";
import { Picture } from "./picture";

/** The "Opening soon" cards with their filter, soonest first: links to a page about each market, nothing else. */
export function PreviewCards({ where }: { where: "real-world" | "local" }) {
  const { previews, priceOf } = usePreviews();
  const [picked, setPicked] = React.useState("All");
  const all = previews?.filter((p) => p.where === where);
  if (!all) return <ListNote>Loading</ListNote>;
  // countries in the order of their markets, so none has a fixed first place
  const groups: string[] = where === "local" ? [...new Set(all.map(groupOf))] : WORLD_TOPICS.filter((g) => all.some((p) => groupOf(p) === g));
  const group = groups.includes(picked) ? picked : "All";
  const cards = all.filter((p) => group === "All" || groupOf(p) === group);
  if (!all.length) return <ListNote>New markets will show up here soon.</ListNote>;
  return (
    <>
      <Choices label={where === "local" ? "Country" : "Topic"} options={["All", ...groups]} value={group} onPick={setPicked} />
      <ul data-testid="previews" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((p) => {
          const price = p.coin ? priceOf(p.coin) : null;
          return (
            <li key={p.key} className="flex">
              <Link
                href={previewHref(p.key)}
                data-testid={`preview-${p.key}`}
                className="flex w-full gap-3.5 rounded-[22px] border border-dashed border-border bg-card p-4 transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Picture art={p.art} versus={p.versus} small className="size-[72px]" />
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
    </>
  );
}
