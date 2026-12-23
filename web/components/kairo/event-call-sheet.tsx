"use client";

import Link from "next/link";
import * as React from "react";

import {
  chances, DEFAULT_SLIPPAGE, localDate, minSharesFor, payoutFor, phaseOf, PHASE_TEXT, plainQuestion, readAmount, safeLink, SLIPPAGES, sourceName, whoDecides,
} from "@/lib/events";
import { cn } from "@/lib/utils";
import { txLink, usdcRaw, useEventQuote, useEventSend, useWalletStatus, type EventPosition, type EventRow } from "@/onchain";
import { usePlayer } from "@/onchain/usePlayer";

import { EventPicture, EventTags } from "./event-cards";
import { INK } from "./tile";

const QUICK = ["0.50", "1", "2"] as const;

/** The call panel of a Real World or Local market: a sheet from the bottom on a phone, a centred panel on a laptop. */
export function EventCallSheet({
  event, startYes, position, nowSec, onClose,
}: {
  event: EventRow | null;
  /** The side that was clicked */
  startYes: boolean;
  position: EventPosition | null;
  nowSec: number | null;
  onClose: () => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const open = event !== null && nowSec !== null;
  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label="Make a call"
      className="fixed inset-x-0 bottom-0 top-auto m-0 h-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain bg-transparent p-0 text-foreground backdrop:bg-black/60 lg:inset-0 lg:m-auto lg:h-fit lg:w-[460px]"
    >
      {open ? <Panel key={event.id} event={event} startYes={startYes} position={position} nowSec={nowSec} onClose={onClose} /> : null}
    </dialog>
  );
}

function Panel({ event, startYes, position, nowSec, onClose }: { event: EventRow; startYes: boolean; position: EventPosition | null; nowSec: number; onClose: () => void }) {
  const [yes, setYes] = React.useState(startYes);
  const [amount, setAmount] = React.useState("1");
  const [slippage, setSlippage] = React.useState<number>(DEFAULT_SLIPPAGE);
  const inputId = React.useId();
  const { address } = usePlayer();
  const { isWrongNetwork } = useWalletStatus();
  const send = useEventSend();

  const phase = phaseOf(event.status, event.lockTime, nowSec);
  const already = position?.stake ?? 0n;
  const otherSide = position !== null && position.yes !== yes;
  const { raw, problem } = readAmount(amount, event.maxStake, already);
  const quote = useEventQuote(event.id, yes, phase === "open" && !otherSide && !send.busy ? raw : null);
  const word = yes ? "YES" : "NO";
  const q = raw !== null && quote.data ? quote.data : null;
  const gets = q && raw !== null ? payoutFor(already + raw, (position?.shares ?? 0n) + q.shares) : null;
  const least = q && raw !== null ? payoutFor(already + raw, (position?.shares ?? 0n) + minSharesFor(q.shares, slippage)) : null;
  const now = chances(event.yes);
  const after = q ? chances(q.newChance).yes : null;

  const label = send.busy
    ? send.text
    : phase !== "open"
      ? PHASE_TEXT[phase]
      : otherSide
        ? `You already called ${position.yes ? "YES" : "NO"} here`
        : problem
          ? problem
          : quote.isError
            ? "This call is not possible right now"
            : !q
              ? "Working it out…"
              : !address
                ? "Connect your wallet to call"
                : `Call ${word} for ${usdcRaw(raw!)} USDC`;
  const can = !send.busy && phase === "open" && !otherSide && raw !== null && q !== null && !!address;
  const source = safeLink(event.source);

  return (
    <div className="kairo-sheet mx-auto w-full max-w-[560px] rounded-t-[28px] border border-b-0 border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:rounded-[28px] lg:border-b">
      <div className="flex items-start gap-3">
        <EventPicture event={event} className="size-14 shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <EventTags event={event} phase={phase} />
          <h2 className="mt-1.5 text-[15px] font-semibold leading-snug">{plainQuestion(event.question)}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          ×
        </button>
      </div>

      {send.done ? (
        <div role="status" className="mt-6 text-center">
          <p className="text-[18px] font-semibold">Your {word} call is in.</p>
          <p className="mt-1 text-[13px] text-muted-foreground">You can follow it in Your calls.</p>
          {send.txHash ? (
            <a href={txLink(send.txHash) ?? undefined} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[13px] underline underline-offset-2">
              View transaction
            </a>
          ) : null}
          <button type="button" onClick={onClose} className="mt-5 h-12 w-full rounded-2xl bg-up text-[15px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground" style={{ color: INK }}>
            Done
          </button>
        </div>
      ) : (
        <>
          <div role="group" aria-label="Your side" className="mt-4 grid grid-cols-2 gap-2">
            {([[true, "YES", now.yes, "var(--color-up)"], [false, "NO", now.no, "var(--color-down)"]] as const).map(([side, text, chance, colour]) => (
              <button
                key={text}
                type="button"
                aria-pressed={side === yes}
                disabled={send.busy}
                onClick={() => setYes(side)}
                className="h-14 rounded-2xl border-2 text-[17px] font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
                style={side === yes ? { background: colour, borderColor: colour, color: INK } : { borderColor: "var(--color-border)", color: colour }}
              >
                {text} {chance}%
              </button>
            ))}
          </div>

          <label htmlFor={inputId} className="mt-4 block text-[12px] font-medium text-muted-foreground">
            Amount (USDC), 0.50 to {Number(event.maxStake) / 1e6}
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              id={inputId}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              disabled={send.busy}
              onChange={(e) => setAmount(e.target.value.replace(",", ".").replace(/[^0-9.]/g, "").slice(0, 9))}
              aria-invalid={problem !== null}
              className="h-12 min-w-0 flex-1 rounded-2xl border border-border bg-background/40 px-3 font-mono text-[20px] font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {QUICK.map((v) => (
              <button
                key={v}
                type="button"
                aria-label={`${v} USDC`}
                aria-pressed={amount === v}
                disabled={send.busy}
                onClick={() => setAmount(v)}
                className={cn("h-12 rounded-2xl border px-3 font-mono text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", amount === v ? "border-up text-up" : "border-border text-muted-foreground")}
              >
                {v}
              </button>
            ))}
          </div>

          <dl data-testid="event-quote" className="mt-4 flex flex-col gap-2 rounded-2xl bg-background/50 px-4 py-3 text-[14px]">
            <Line name="You pay" value={raw !== null ? `${usdcRaw(raw)} USDC` : "-"} />
            <Line name={already > 0n ? "You get if right, all your calls here" : "You get if right"} value={gets !== null ? `${usdcRaw(gets)} USDC` : "-"} strong />
            <Line name={`${word} chance after your call`} value={after !== null ? `${after}%` : "-"} />
          </dl>

          <div role="group" aria-label="Slippage limit" className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
            <span className="mr-auto">Slippage limit</span>
            {SLIPPAGES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === slippage}
                disabled={send.busy}
                onClick={() => setSlippage(s)}
                className={cn("h-9 rounded-full border px-3 font-mono font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", s === slippage ? "border-up text-up" : "border-border")}
              >
                {s}%
              </button>
            ))}
            <span className="w-full">{least !== null ? `If others call first, you still get at least ${usdcRaw(least)} USDC if right, or the call is not made.` : "The call is not made if the chance moves more than this."}</span>
          </div>

          <button
            type="button"
            disabled={!can}
            onClick={() => {
              if (can) void send.placeCall(event.id, yes, raw, minSharesFor(q.shares, slippage));
            }}
            className="mt-4 min-h-14 w-full rounded-2xl px-3 text-[16px] font-bold transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground disabled:cursor-not-allowed disabled:opacity-50"
            style={can ? { background: yes ? "var(--color-up)" : "var(--color-down)", color: INK } : { background: "var(--color-muted)" }}
          >
            {label}
          </button>
          <p role="status" className="mt-2 min-h-[1lh] text-center text-[12px] text-muted-foreground">
            {send.error ?? (isWrongNetwork && address ? "Your wallet will ask to switch to Arc first." : address ? "Your wallet may ask twice: first to allow this amount, then to make the call." : "")}
          </p>
        </>
      )}

      <details className="mt-3 rounded-2xl border border-border px-4 py-3 text-[13px]">
        <summary className="cursor-pointer font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Exact rule for this market</summary>
        <p className="mt-2 whitespace-pre-line leading-relaxed text-muted-foreground">{event.rules}</p>
        <p className="mt-2 text-muted-foreground">
          Calls close {localDate(event.lockTime)}. Result from {localDate(event.resultTime)}. No result by {localDate(event.deadline)}: everyone is refunded.
        </p>
        {source ? (
          <a href={source} target="_blank" rel="noreferrer" className="mt-2 inline-block underline underline-offset-2">
            Source: {sourceName(event.source)}
          </a>
        ) : null}
      </details>
      <p data-testid="who-decides" className="mt-3 text-center text-[12px] leading-snug text-muted-foreground">
        {whoDecides(event, localDate(event.resultTime))}{" "}
        <Link href="/market-rules" className="font-semibold text-foreground underline underline-offset-2">
          Full rules
        </Link>
      </p>
    </div>
  );
}

function Line({ name, value, strong }: { name: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className={cn("whitespace-nowrap font-mono tabular-nums", strong ? "text-[18px] font-bold text-up" : "font-semibold")}>{value}</dd>
    </div>
  );
}
