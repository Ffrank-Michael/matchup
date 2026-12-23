import Link from "next/link";

import { artOf, countryOf, isFinished, phaseOf } from "@/lib/events";
import { shortTitle } from "@/lib/event-title";
import { eventHref } from "@/lib/market-links";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { ListNote, RowList } from "./market-row";
import { Picture } from "./picture";
import { INK } from "./tile";

const SHOWN = 6;

/** Finished Real World and Local markets, newest first: the question and how it ended. */
export function PastEvents({ events, nowSec }: { events: EventRow[]; nowSec: number }) {
  const done = events.filter((e) => isFinished(phaseOf(e.status, e.lockTime, nowSec))).sort((a, b) => b.resultTime - a.resultTime).slice(0, SHOWN);
  if (!done.length) return <ListNote>No market of this kind has finished yet.</ListNote>;
  return (
    <RowList>
      {done.map((e) => {
        const phase = phaseOf(e.status, e.lockTime, nowSec);
        const colour = phase === "yes" ? "var(--color-up)" : "var(--color-down)";
        return (
          <li key={e.id} className="flex items-center gap-3 p-3.5">
            <Picture arts={[artOf(e, countryOf(e, EVENT_CONTRACT))]} className="size-11 rounded-xl" />
            <Link href={eventHref(e.id)} className="min-w-0 flex-1 rounded-md text-[14px] font-medium leading-snug hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {shortTitle(e)}
            </Link>
            <span className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold" style={phase === "refunded" ? { background: "var(--color-muted)" } : { background: colour, color: INK }}>
              {phase === "refunded" ? "Refunded" : phase === "yes" ? "YES" : "NO"}
            </span>
          </li>
        );
      })}
    </RowList>
  );
}
