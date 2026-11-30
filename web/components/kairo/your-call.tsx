"use client";

import Link from "next/link";
import * as React from "react";


import type { Agent } from "@/lib/agents";
import { formatCountdown, frameWords, type Market } from "@/lib/markets";
import { WAITING_TEXT } from "@/lib/one-sided";
import { cn } from "@/lib/utils";
import { APPROVAL_NOTICE, BETA_LIMIT_USDC, estimatePayout, STATUS_TEXT, useMakeCall, usdc, useUsdc, useWalletStatus } from "@/onchain";

import { AgentAvatar } from "./agent-avatar";
import { INK, Tile } from "./tile";
import { usePlayer } from "@/onchain/usePlayer";
import { GOOGLE_STATUS_TEXT } from "@/lib/circle-calls";
import { THIN_MARKET_NOTE, usesThinMarket } from "@/lib/price-rule";
import { doesBetter, localClock, ONE_HOUR_ROUND, RATIO_TIE_LINE, roundRunsLine, roundWindow, ratioSidesLine } from "@/lib/coin-vs-coin";
import { useHydrated } from "@/lib/use-hydrated";

export type Side = "UP" | "DOWN";

const MAX_STAKE = BETA_LIMIT_USDC; // beta limit: 10 USDC per wallet in each round, enforced on the site (the contract itself only has the 0.10 minimum)
const QUICK = ["1", "5", "10"] as const;
const URGENT_SECONDS = 60;

/** Keep digits and one dot, at most 6 decimals (USDC has 6). */
function cleanAmount(raw: string) {
  const s = raw.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = s.split(".");
  if (rest.length === 0) return whole.slice(0, 7);
  return `${whole.slice(0, 7)}.${rest.join("").slice(0, 6)}`;
}

/** 1 -> "$1", 0.5 -> "$0.50" */
const dollars = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

function Ring({ secondsLeft, roundSeconds }: { secondsLeft: number | null; roundSeconds: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const frac = secondsLeft === null ? 1 : Math.max(0, Math.min(1, secondsLeft / roundSeconds));
  const urgent = secondsLeft !== null && secondsLeft <= URGENT_SECONDS;
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" className={cn("shrink-0 -rotate-90", urgent && "animate-pulse motion-reduce:animate-none")} aria-hidden>
      <circle cx="26" cy="26" r={r} fill="none" strokeWidth="5" style={{ stroke: INK, opacity: 0.15 }} />
      <circle cx="26" cy="26" r={r} fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ stroke: INK, transition: "stroke-dashoffset 1s linear" }} />
    </svg>
  );
}

/**
 * The big lime panel: choose a time frame, UP or DOWN and an amount, then confirm. The market (BTC, ETH, SOL) is chosen by the
 * cards at the top, not here. Everything about the round comes from the contract.
 */
export function YourCall({
  frames,
  frame,
  onFrame,
  market,
  secondsLeft,
  side: pickedSide,
  onSide,
  amount,
  onAmount,
  backing,
  backingCall,
  onClearBacking,
  chain,
  onCalled,
  sharedNote,
  index,
  className,
}: {
  /** The time frames that exist (round lengths in seconds) */
  frames: number[];
  frame: number;
  onFrame: (roundSeconds: number) => void;
  /** The market that the selected card + time frame make */
  market: Market;
  /** Seconds until the next lock of this market; null before the clock is known */
  secondsLeft: number | null;
  /** The side the visitor picked (ignored while backing an agent: then the agent's side counts) */
  side: Side | null;
  onSide: (side: Side) => void;
  amount: string;
  onAmount: (amount: string) => void;
  /** An agent the user chose to back, if any */
  backing: Agent | null;
  /** The backed agent's call on the open round of this market; null while it has not called yet */
  backingCall: Side | null;
  onClearBacking: () => void;
  /** The market as the contract has it right now (the round to call, the smallest call, the money on that round); null until read */
  chain: { nextRound: number; minStake: bigint; paused: boolean; upTotal: bigint; downTotal: bigint } | null;
  /** Called once when a call has gone through: which market and round it was for */
  onCalled: (marketId: number, roundIndex: number) => void;
  /** What a share link did (lib/share-link.ts), shown at the top of the panel; null when the page was not opened from one */
  sharedNote?: string | null;
  index: number;
  className?: string;
}) {
  const ratio = market.kind === "ratio" ? (market.pair.split("/") as [string, string]) : null; // ["ETH", "BTC"]
  const hydrated = useHydrated();
  const roundTimes = hydrated && chain ? roundWindow(market, chain.nextRound) : null;
  const parsed = amount === "" || amount === "." ? null : Number(amount);
  const minStake = chain ? Number(chain.minStake) / 1e6 : 0.1; // the market's own minimum, read from the contract
  const tooSmall = parsed !== null && parsed < minStake;
  const tooBig = parsed !== null && parsed > MAX_STAKE;
  const inputId = React.useId();
  const { address } = usePlayer();
  const connected = !!address;
  const { isWrongNetwork: wrongNetwork } = useWalletStatus();
  const call = useMakeCall();
  // a Google wallet confirms in Circle's window, not "your wallet"
  const statusText: string =
    call.via === "google" && call.status in GOOGLE_STATUS_TEXT
      ? GOOGLE_STATUS_TEXT[call.status as keyof typeof GOOGLE_STATUS_TEXT]
      : STATUS_TEXT[call.status];
  // Backing an agent: its side is the call. Until it has called this round there is no side, and the button waits.
  const side: Side | null = backing ? backingCall : pickedSide;

  // the round the last call was for: when it goes through, the watch sheet opens on it
  const [sent, setSent] = React.useState<{ marketId: number; roundIndex: number } | null>(null);
  const status = call.status;
  const handled = React.useRef<typeof sent>(null); // tell the page about each call once, even if `onCalled` changes
  React.useEffect(() => {
    if (status === "done" && sent && handled.current !== sent) {
      handled.current = sent;
      onCalled(sent.marketId, sent.roundIndex);
    }
  }, [status, sent, onCalled]);
  const busy = ["checking", "approve-wallet", "approve-confirming", "call-wallet", "call-confirming"].includes(call.status);
  const amountRaw = parsed !== null && !tooSmall && !tooBig && Number.isFinite(parsed) ? BigInt(Math.round(parsed * 1_000_000)) : null;
  const canConfirm = connected && !wrongNetwork && !busy && !!chain && !chain.paused && !!side && amountRaw !== null && amountRaw >= chain.minStake;
  const estimate = chain && side && amountRaw !== null ? estimatePayout(side, amountRaw, chain.upTotal, chain.downTotal) : null;
  // the approval step comes when the wallet's permission is below the call (same test as useMakeCall); until it is known, no notice
  const { allowanceRaw } = useUsdc();
  const needsApproval = connected && allowanceRaw !== null && allowanceRaw < (amountRaw ?? 1n);
  const confirmLabel = !chain
    ? "Loading…"
    : chain.paused
      ? "This market is paused"
      : backing && !side
        ? `Waiting for ${backing.name}`
        : !side
        ? ratio
          ? `Pick ${ratio[0]} or ${ratio[1]}`
          : `Pick ${market.sides.UP} or ${market.sides.DOWN}`
        : amountRaw === null || parsed === null
          ? "Enter an amount"
          : !connected
            ? "Connect your wallet to call"
            : wrongNetwork
              ? "Switch network in your wallet"
              : backing
                ? (
                    <>
                      <span className="sm:hidden">{`Back ${backing.name} · ${market.sides[side]} · ${dollars(parsed)}`}</span>
                      <span className="hidden sm:inline">{`Back ${backing.name} · ${market.sides[side]} on ${market.label} · ${frameWords(market.roundSeconds)} · ${dollars(parsed)}`}</span>
                    </>
                  )
                : ratio
                  ? `Call ${doesBetter(ratio[side === "UP" ? 0 : 1])} · ${market.label} · ${frameWords(market.roundSeconds)} · ${dollars(parsed)}`
                  : `Call ${side} on ${market.key} · ${frameWords(market.roundSeconds)} · ${dollars(parsed)}`;

  return (
    <Tile
      id="your-call"
      title={`Your call · ${ratio ? market.label : market.pair}`}
      accent
      action={
        <span className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider" style={{ borderColor: "color-mix(in oklch, black 35%, transparent)" }}>
          Beta
        </span>
      }
      index={index}
      className={className}
    >
      {sharedNote ? (
        <p data-testid="shared-note" className="mb-3 rounded-2xl px-3 py-2 text-[12px] font-semibold leading-snug" style={{ background: "color-mix(in oklch, black 12%, transparent)" }}>
          {sharedNote}
        </p>
      ) : null}

      {/* countdown: the call is always for the NEXT round */}
      <div className="flex items-center gap-3">
        <Ring secondsLeft={secondsLeft} roundSeconds={market.roundSeconds} />
        <div className="min-w-0">
          <p className="font-mono text-[34px] font-semibold leading-none tracking-[-0.04em] tabular-nums" aria-label="next round starts in">
            {secondsLeft === null ? "--:--" : formatCountdown(secondsLeft)}
          </p>
          <p className="mt-1 text-[12px] font-medium opacity-75">Calling for the next round closes in</p>
        </div>
      </div>
      {/* When the round being called runs, in the visitor's own clock. From the contract's next round (the same round the countdown
        counts down to): it starts at its lock (docs/RULES.md rule 2: lockOffset + round * roundLength) and ends one round length
        later. Only in the browser after hydration (the server knows neither the round nor the visitor's time zone). */}
      {roundTimes ? (
        <p data-testid="round-runs" className="mt-2 text-[12px] font-semibold leading-snug">
          {roundRunsLine(localClock(roundTimes.start), localClock(roundTimes.end))}
        </p>
      ) : null}

      {backing ? (
        <div className="mt-4">
          <span className="inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-[13px] font-semibold" style={{ background: "color-mix(in oklch, black 14%, transparent)" }}>
            <AgentAvatar agent={backing} size={26} />
            Backing {backing.name}
            <button type="button" onClick={onClearBacking} aria-label={`Stop backing ${backing.name}`} className="grid size-6 place-items-center rounded-full text-[13px] leading-none hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current">
              ✕
            </button>
          </span>
          {!backingCall ? <p className="mt-1.5 text-[12px] font-medium opacity-80">{backing.name} hasn&apos;t called this round yet</p> : null}
        </div>
      ) : null}

      {/* time frame: one row of buttons; a Coin vs Coin market has only 1-hour rounds, so it shows that as one pill instead */}
      {ratio ? (
        <span
          data-testid="one-hour-round"
          className="mt-4 inline-flex self-start rounded-full px-3.5 py-1.5 text-[13px] font-bold leading-none"
          style={{ background: INK, color: "var(--color-up)" }}
        >
          {ONE_HOUR_ROUND}
        </span>
      ) : (
      <div role="group" aria-label="Time frame" className="mt-4">
        <p className="mb-1.5 text-[12px] font-semibold opacity-75">Time frame</p>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${frames.length}, minmax(0, 1fr))` }}>
          {frames.map((f) => {
            const on = f === frame;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => onFrame(f)}
                className="h-11 rounded-2xl border-2 px-1 text-[14px] font-bold tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2"
                style={on ? { background: INK, borderColor: INK, color: "var(--color-up)" } : { background: "color-mix(in oklch, white 28%, transparent)", borderColor: "color-mix(in oklch, black 20%, transparent)", color: INK }}
              >
                {frameWords(f)}
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* UP / DOWN (coin vs coin: "ETH wins" / "BTC wins", which are UP / DOWN on the chain) */}
      <div role="group" aria-label="Your call" className="mt-4 grid grid-cols-2 gap-3">
        {(
          [
            ["UP", "Higher than start price", "var(--color-up)"],
            ["DOWN", "Lower than start price", "var(--color-down)"],
          ] as const
        ).map(([s, hint, colour]) => {
          const on = side === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => {
                if (backing) onClearBacking(); // choosing a side yourself ends the backing
                onSide(s);
              }}
              className="flex h-[88px] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 text-[26px] font-bold tracking-[-0.02em] transition-[background-color,transform] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transition-none"
              style={on ? { background: INK, borderColor: INK, color: colour } : { background: "color-mix(in oklch, white 28%, transparent)", borderColor: "color-mix(in oklch, black 20%, transparent)", color: INK }}
            >
              {ratio ? (
                // coin vs coin: the coin, big, then "does better" (no arrow: neither coin has to go up)
                <>
                  <span className="sr-only">{doesBetter(ratio[s === "UP" ? 0 : 1])}</span>
                  <span aria-hidden className="text-[28px] leading-none">{ratio[s === "UP" ? 0 : 1]}</span>
                  <span aria-hidden className="text-[15px] font-semibold leading-tight">does better</span>
                </>
              ) : (
                <>
                  <span aria-hidden className="text-[20px] leading-none">
                    {s === "UP" ? "▲" : "▼"}
                  </span>
                  <span>{market.sides[s]}</span>
                  <span className="text-[11px] font-medium opacity-70">{hint}</span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {ratio ? (
        <p data-testid="ratio-sides-line" className="mt-2 text-[12px] font-medium leading-snug opacity-80">
          {ratioSidesLine(ratio[0], ratio[1])} {RATIO_TIE_LINE}
        </p>
      ) : null}

      {/* amount */}
      <div className="mt-5">
        <label htmlFor={inputId} className="text-[12px] font-medium opacity-75">
          Amount (USDC)
        </label>
        <div className="mt-1 flex items-baseline gap-1 border-b-2 pb-1" style={{ borderColor: "color-mix(in oklch, black 30%, transparent)" }}>
          <span className="font-mono text-[34px] font-semibold leading-none opacity-60">$</span>
          <input
            id={inputId}
            inputMode="decimal"
            autoComplete="off"
            placeholder="1"
            value={amount}
            onChange={(e) => onAmount(cleanAmount(e.target.value))}
            onBlur={() => {
              if (parsed === null) onAmount("1");
            }}
            aria-invalid={tooSmall || tooBig}
            aria-describedby={`${inputId}-hint`}
            className="min-w-0 flex-1 bg-transparent font-mono text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums outline-none placeholder:opacity-30"
          />
        </div>
        <p id={`${inputId}-hint`} className={cn("mt-1.5 text-[12px]", tooSmall || tooBig ? "font-semibold" : "opacity-70")}>
          {tooBig ? `Beta limit: ${MAX_STAKE} USDC per round.` : tooSmall ? `The smallest call is $${minStake.toFixed(2)}.` : `Minimum $${minStake.toFixed(2)} · Beta limit ${MAX_STAKE} USDC per round`}
        </p>
        <div className="mt-3 flex gap-2">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onAmount(q)}
              aria-pressed={amount === q}
              className="flex-1 rounded-full border-2 py-2 font-mono text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
              style={amount === q ? { background: INK, borderColor: INK, color: "var(--color-up)" } : { borderColor: "color-mix(in oklch, black 25%, transparent)" }}
            >
              ${q}
            </button>
          ))}
        </div>
      </div>

      {/* the money box: exactly two lines (the contract's numbers) */}
      {chain ? (
        <div className="mt-5 rounded-2xl px-3.5 py-3 text-[13px] leading-snug" style={{ background: "color-mix(in oklch, black 10%, transparent)" }}>
          <p className="font-mono font-semibold tabular-nums">
            {/* Coin vs Coin: the coins' names, as on the buttons (no arrows: neither coin has to go up) */}
            {ratio
              ? `${ratio[0]} ${usdc(chain.upTotal)} · ${ratio[1]} ${usdc(chain.downTotal)}`
              : <>▲ {market.sides.UP} {usdc(chain.upTotal)} · ▼ {market.sides.DOWN} {usdc(chain.downTotal)}</>}
          </p>
          <p className="mt-1.5">
            {estimate?.kind === "refund" ? (
              <>{WAITING_TEXT}</>
            ) : (
              <>
                If you win <span className="font-mono font-semibold tabular-nums">{estimate ? `+${usdc(estimate.bonus)}` : "—"}</span> · If you lose{" "}
                <span className="font-mono font-semibold tabular-nums">{estimate ? `−${usdc(estimate.lose)}` : "—"}</span>
              </>
            )}
          </p>
        </div>
      ) : null}

      {needsApproval ? <p className="mt-4 text-[11px] leading-snug opacity-80">{APPROVAL_NOTICE}</p> : null}

      {/* confirm */}
      <button
        type="button"
        disabled={!canConfirm}
        onClick={() => {
          if (side && chain) {
            setSent({ marketId: market.id, roundIndex: chain.nextRound });
            void call.makeCall({ marketId: market.id, round: chain.nextRound, side, amountUsdc: amount });
          }
        }}
        className="mt-4 flex min-h-14 w-full items-center justify-center rounded-2xl px-3 py-2 text-center text-[16px] font-bold leading-tight transition-opacity disabled:cursor-not-allowed"
        style={canConfirm ? { background: INK, color: "var(--color-up)" } : { background: "color-mix(in oklch, black 22%, transparent)", color: INK, opacity: 0.6 }}
      >
        {busy ? statusText.replace("…", "") : confirmLabel}
      </button>

      {call.status === "done" || call.status === "failed" ? (
        <div className="mt-2 text-center text-[12px] leading-snug" role="status">
          <p className="font-semibold">{call.status === "failed" ? (call.errorMessage ?? STATUS_TEXT.failed) : statusText}</p>
          {call.errorTechnical && call.status === "failed" ? <p className="mt-0.5 break-words text-[11px] opacity-60">{call.errorTechnical}</p> : null}
          {call.status === "done" && sent ? (
            <button type="button" onClick={() => onCalled(sent.marketId, sent.roundIndex)} className="underline underline-offset-2">
              View your call
            </button>
          ) : null}
          {call.status === "done" || call.status === "failed" ? (
            <button type="button" onClick={call.reset} className="ml-3 underline underline-offset-2">
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}

      {market.kind === "ratio" ? <RatioNotice market={market} /> : null}
      {usesThinMarket(market.key) ? <ThinMarketNotice /> : null}

      {/* the rule, in one line */}
      <p className="mt-4 text-center text-[11px] leading-snug opacity-80">
        2% fee on the matched money · Money back if no one is on the other side ·{" "}
        <Link href="/how-it-works" className="font-semibold underline underline-offset-2">
          How it works →
        </Link>
      </p>
    </Tile>
  );
}

/**
 * Coin vs coin, said plainly next to the buttons: what wins, and that the prices are relayed (the trust the market rests on).
 * The same words are on the How it works page.
 */
/** SOL markets (SOL/USD and SOL vs BTC): the price is a single trade from a thin market (docs/RUNBOOK.md, "Known limits"). */
function ThinMarketNotice() {
  return (
    <p role="note" data-testid="thin-market-note" className="mt-4 rounded-2xl border-2 px-3.5 py-3 text-[12px] leading-snug" style={{ borderColor: "color-mix(in oklch, black 30%, transparent)" }}>
      {THIN_MARKET_NOTE}
    </p>
  );
}

function RatioNotice({ market }: { market: Market }) {
  const [a, b] = market.pair.split("/");
  return (
    <div role="note" className="mt-4 rounded-2xl border-2 px-3.5 py-3 text-[12px] leading-snug" style={{ borderColor: "color-mix(in oklch, black 30%, transparent)" }}>
      {/* what wins is said once, under the buttons (ratioSidesLine); this note is only about the trust the market rests on */}
      <p>
        <span className="font-semibold">The prices are relayed.</span> Our runner works out the {a}/{b} ratio from Bitfinex trades and
        pushes it to the chain. The contract only checks it is within 2.5% of Chainlink&apos;s own ratio, and a typical hour moves far
        less than that, so you are trusting the runner to push the real ratio. Each pushed ratio is public on the chain, but the two
        Bitfinex trades behind it are kept only in the runner&apos;s own log, so you cannot check them yourself yet.
      </p>
    </div>
  );
}
