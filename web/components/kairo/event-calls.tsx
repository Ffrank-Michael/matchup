"use client";

import Link from "next/link";

import { shortTitle } from "@/lib/event-title";
import { localDate, myResult, payoutFor, phaseOf } from "@/lib/events";
import { eventHref } from "@/lib/market-links";
import { RESULT_TAG_COLOURS, resultTagText } from "@/lib/result-tag";
import { claimLabel, txLink, usdc, useEventSend, type EventPosition, type EventRow } from "@/onchain";

import { INK } from "./tile";

/** The Real World and Local rows of Your calls. Money that can be claimed comes first. */
export function EventCalls({ positions, events, nowSec }: { positions: EventPosition[]; events: EventRow[]; nowSec: number }) {
  const send = useEventSend();
  const rows = [...positions].sort((a, b) => Number(b.claimable > 0n) - Number(a.claimable > 0n));
  return (
    <div data-testid="event-calls">
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((p) => {
          const e = events[p.id];
          if (!e) return null;
          const result = myResult(phaseOf(e.status, e.lockTime, nowSec), p.yes);
          const profit = payoutFor(p.stake, p.shares) - p.stake;
          const amount = result.kind === "won" ? usdc(profit) : result.kind === "lost" ? usdc(p.stake) : null;
          return (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
              <div className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: p.yes ? "var(--color-up)" : "var(--color-down)", color: INK }}>
                    {p.yes ? "YES" : "NO"}
                  </span>
                  <span className="font-mono tabular-nums">{usdc(p.stake)}</span>
                  {result.kind ? (
                    <span className="rounded-full border px-2.5 py-1 text-[13px] font-bold leading-none tabular-nums" style={RESULT_TAG_COLOURS[result.kind]}>
                      {resultTagText(result.kind, amount)}
                    </span>
                  ) : (
                    <span className="rounded-full border border-border px-2.5 py-1 text-[12px] font-semibold leading-none">{result.text}</span>
                  )}
                </span>
                <Link href={eventHref(e.id)} className="mt-1 block rounded-md leading-snug hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {shortTitle(e)}
                </Link>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {result.kind === null
                    ? `If right you get ${usdc(p.stake + profit)} · result from ${localDate(e.resultTime)}`
                    : p.claimed
                      ? result.kind === "won" ? "Paid out" : "Money returned"
                      : localDate(e.resultTime)}
                </span>
              </div>
              {p.claimable > 0n ? (
                <button
                  type="button"
                  disabled={send.busy}
                  onClick={() => void send.claim(p.id)}
                  className="shrink-0 rounded-full bg-up px-3 py-1.5 text-[12px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground disabled:opacity-60"
                  style={{ color: INK }}
                >
                  {claimLabel(result.kind === "refunded" ? "refund" : "win")} {usdc(p.claimable)}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {send.busy || send.done || send.error ? (
        <p role="status" className="mt-2 text-[12px] text-muted-foreground">
          {send.error ?? (send.done ? "Done. The money is in your wallet." : send.text)}{" "}
          {send.txHash ? (
            <a href={txLink(send.txHash) ?? undefined} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              View transaction
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
