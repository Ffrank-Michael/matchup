import Link from "next/link";
import type * as React from "react";

import { typeHref, typeOf, type TypeKey } from "@/lib/market-links";

import { Picture } from "./picture";

/**
 * The page of one market, the same for every type. Laptop: the question and everything about it on the left, the call panel on the
 * right. Phone: one column, with the panel right after the question.
 */
export function MarketLayout({ type, arts, question, tags, time, extra, panel, children }: {
  type: TypeKey;
  arts: readonly string[];
  question: string;
  /** Small words above the question */
  tags?: readonly string[];
  /** How long is left and when the result comes: the only times on the page */
  time: React.ReactNode;
  /** Under the question: the round lengths, the live price */
  extra?: React.ReactNode;
  panel: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr] lg:gap-x-6">
      <section data-testid="question" className="flex flex-col gap-4">
        <Link href={typeHref(type)} className="self-start rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span aria-hidden>← </span>
          {typeOf(type)?.label}
        </Link>
        <div className="flex items-start gap-4">
          <Picture arts={arts} className="size-16 sm:size-[84px]" />
          <div className="min-w-0 flex-1">
            {tags?.length ? <p className="mb-1 text-[12px] font-medium text-muted-foreground">{tags.join(" · ")}</p> : null}
            <h1 className="text-[22px] font-bold leading-[1.15] tracking-[-0.025em] text-balance sm:text-[30px]">{question}</h1>
          </div>
        </div>
        <div data-testid="market-time" className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[14px] text-muted-foreground">
          {time}
        </div>
        {extra}
      </section>
      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">{panel}</div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </main>
  );
}

/** "Calls close in 04:31" with the number standing out. */
export function BigTime({ label, value, spoken }: { label: string; value: string; spoken: string }) {
  return (
    <span>
      {label}{" "}
      <span className="font-mono text-[20px] font-semibold tabular-nums text-foreground" aria-hidden>
        {value}
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
