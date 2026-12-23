import Link from "next/link";
import type * as React from "react";

import { timeLeft, timeLeftWords } from "@/lib/closing-soon";
import { cn } from "@/lib/utils";

import { Picture } from "./picture";

export type RowSide = { name: string; line: string; href: string };
/** One market in a list, whatever its type. */
export type Row = {
  key: string;
  arts: readonly string[];
  title: string;
  href: string;
  /** Small grey words under the title: the type, the round length, the live price */
  meta: string;
  closesAt: number;
  /** First the green side, then the purple one. null: no sides to call (closed, or not open yet) */
  sides: readonly [RowSide, RowSide] | null;
  /** In place of the sides: "Waiting for result", "Opening soon" */
  state?: string;
  /** Someone is waiting for the other side */
  note?: string | null;
};

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function RowList({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className="divide-y divide-border overflow-hidden rounded-[26px] border border-border bg-card">
      {children}
    </ul>
  );
}

/** Picture, question, time left and the two sides. The sides open the market's page with that side picked; nothing is called here. */
export function MarketRow({ row, nowSec }: { row: Row; nowSec: number }) {
  const left = row.closesAt - nowSec;
  return (
    <li data-testid={`row-${row.key}`} className="grid grid-cols-[52px_1fr_auto] items-center gap-x-3 gap-y-3 p-3.5 sm:grid-cols-[60px_1fr_auto_minmax(280px,320px)] sm:gap-x-4 sm:p-4">
      <Picture arts={row.arts} className="size-[52px] sm:size-[60px]" />
      <div className="min-w-0">
        <Link href={row.href} className={cn("rounded-md text-[15px] font-semibold leading-snug tracking-[-0.01em] hover:underline hover:underline-offset-4 sm:text-[16px]", ring)}>
          {row.title}
        </Link>
        <p className="mt-0.5 text-[12px] text-muted-foreground">{row.meta}</p>
        {row.note ? <p className="mt-0.5 text-[12px] font-semibold text-[oklch(0.75_0.18_55)]">{row.note}</p> : null}
      </div>
      {row.sides ? (
        <p className="text-right font-mono text-[14px] font-semibold tabular-nums sm:text-[15px]">
          <span aria-hidden>{timeLeft(left)}</span>
          <span className="sr-only">Closes in {timeLeftWords(left)}</span>
        </p>
      ) : (
        <span className="hidden sm:block" />
      )}
      {row.sides ? (
        <div className="col-span-3 grid grid-cols-2 gap-2 sm:col-span-1">
          {row.sides.map((s, i) => (
            <Link
              key={s.name}
              href={s.href}
              className={cn("flex min-h-11 flex-col items-center justify-center rounded-2xl border px-2 py-1.5 text-center transition-colors", ring, i === 0 ? "border-up/45 bg-up/10 hover:bg-up/20" : "border-down/45 bg-down/10 hover:bg-down/20")}
            >
              <span className={cn("text-[14px] font-bold leading-tight", i === 0 ? "text-up" : "text-down")}>{s.name}</span>
              <span className="text-[11px] leading-tight tabular-nums text-foreground/85">{s.line}</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="col-span-3 text-[13px] font-semibold text-muted-foreground sm:col-span-1 sm:text-right">{row.state}</p>
      )}
    </li>
  );
}

/** A list with nothing in it, or still loading. */
export function ListNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-[26px] border border-dashed border-border px-5 py-8 text-center text-[14px] text-muted-foreground">
      {children}
    </p>
  );
}
