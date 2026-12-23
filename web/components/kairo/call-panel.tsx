"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

import { INK, Tile } from "./tile";

// The one call panel of the site. Every type of market uses it, so they all look and work the same: sides, amount, what you pay, what
// you get if right, one button, one short line on how it pays. Only the names of the sides change (UP and DOWN, ETH and BTC, YES and NO).
// It only draws: it knows no wallet, no contract and no network. Who uses it: round-call.tsx (Up or Down, Coin vs Coin), event-call.tsx
// (Real World, Local) and preview-call.tsx ("Opening soon", everything switched off).

export type PanelSide<K extends string> = {
  key: K;
  /** "UP", "ETH", "YES" */
  name: string;
  /** The small line under the name: "Higher than start price", "42% · $1 pays $2.12" */
  line: string;
  /** "▲" / "▼" for a price going up or down */
  arrow?: string;
};

const soft = (percent: number) => `color-mix(in oklch, black ${percent}%, transparent)`;
const chosen = (colour: string) => ({ background: INK, borderColor: INK, color: colour });
const open = { background: "color-mix(in oklch, white 28%, transparent)", borderColor: soft(20), color: INK };
const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 focus-visible:ring-offset-up";

/** Keep digits and one dot, at most 6 decimals (USDC has 6). */
export function cleanAmount(raw: string) {
  const [whole, ...rest] = raw.replace(",", ".").replace(/[^0-9.]/g, "").split(".");
  return rest.length === 0 ? whole.slice(0, 7) : `${whole.slice(0, 7)}.${rest.join("").slice(0, 6)}`;
}

export function CallPanel<K extends string>({
  sides,
  side,
  onSide,
  amount,
  onAmount,
  quick,
  amountHint,
  amountWrong = false,
  pay,
  get,
  getLabel = "What you get if right",
  getNote,
  button,
  canCall,
  onCall,
  off = false,
  howItPays,
  before,
  after,
  notes,
  index = 1,
  className,
}: {
  /** First the green side, then the purple one */
  sides: readonly [PanelSide<K>, PanelSide<K>];
  side: K | null;
  onSide?: (side: K) => void;
  amount: string;
  onAmount?: (amount: string) => void;
  /** The amounts one tap away */
  quick: readonly string[];
  /** The limits, or what is wrong with the amount */
  amountHint: string;
  amountWrong?: boolean;
  /** "$1.00", or null while there is nothing to say */
  pay: string | null;
  get: string | null;
  getLabel?: string;
  /** A line under the two numbers */
  getNote?: React.ReactNode;
  button: React.ReactNode;
  canCall: boolean;
  onCall?: () => void;
  /** Everything switched off (a call is being sent, or the market is not open) */
  off?: boolean;
  /** One short line: this type of market's own money rule */
  howItPays: React.ReactNode;
  /** Above the sides: a shared round, the agent being backed */
  before?: React.ReactNode;
  /** Right under the button: what happened to the call */
  after?: React.ReactNode;
  /** At the very bottom: notes only some markets have */
  notes?: React.ReactNode;
  index?: number;
  className?: string;
}) {
  const inputId = React.useId();
  return (
    <Tile id="your-call" title="Your call" accent index={index} className={cn("scroll-mt-4", className)}>
      {before ? <div className="mb-4 flex flex-col items-start gap-2">{before}</div> : null}

      <div role="group" aria-label="Your side" className="grid grid-cols-2 gap-3">
        {sides.map((s, i) => {
          const on = side === s.key;
          return (
            <button
              key={s.key}
              type="button"
              data-testid={`side-${s.name}`}
              aria-pressed={on}
              disabled={off}
              onClick={() => onSide?.(s.key)}
              className={cn("flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 py-2 text-center transition-[background-color,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 motion-reduce:transition-none", ring)}
              style={on ? chosen(i === 0 ? "var(--color-up)" : "var(--color-down)") : open}
            >
              <span className="flex items-center gap-1.5 text-[26px] font-bold leading-none tracking-[-0.02em]">
                {s.arrow ? <span aria-hidden className="text-[16px]">{s.arrow}</span> : null}
                {s.name}
              </span>
              <span className="text-[12px] font-semibold leading-tight tabular-nums">{s.line}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-5">
        <label htmlFor={inputId} className="text-[12px] font-semibold">
          Amount (USDC)
        </label>
        <div className="mt-1 flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-baseline gap-1 border-b-2 pb-1 focus-within:border-current" style={{ borderColor: soft(35) }}>
            <span aria-hidden className="font-mono text-[28px] font-semibold leading-none opacity-60">$</span>
            <input
              id={inputId}
              inputMode="decimal"
              autoComplete="off"
              placeholder="1"
              value={amount}
              disabled={off}
              onChange={(e) => onAmount?.(cleanAmount(e.target.value))}
              onBlur={() => {
                if (amount === "" || amount === ".") onAmount?.("1");
              }}
              aria-invalid={amountWrong}
              aria-describedby={`${inputId}-hint`}
              className="w-full min-w-0 bg-transparent font-mono text-[32px] font-semibold leading-none tracking-[-0.04em] tabular-nums outline-none placeholder:opacity-30 disabled:cursor-not-allowed"
            />
          </div>
          {quick.map((q) => (
            <button
              key={q}
              type="button"
              aria-label={`${q} USDC`}
              aria-pressed={amount === q}
              disabled={off}
              onClick={() => onAmount?.(q)}
              className={cn("h-11 min-w-11 rounded-full border-2 px-2 font-mono text-[13px] font-semibold transition-colors disabled:cursor-not-allowed", ring)}
              style={amount === q ? chosen("var(--color-up)") : { borderColor: soft(28) }}
            >
              ${q.includes(".") ? Number(q).toFixed(2) : q}
            </button>
          ))}
        </div>
        <p id={`${inputId}-hint`} className={cn("mt-1.5 text-[12px]", amountWrong ? "font-bold" : "font-medium")}>
          {amountHint}
        </p>
      </div>

      <dl data-testid="call-money" className="mt-4 flex flex-col gap-1.5 rounded-2xl px-3.5 py-3" style={{ background: soft(10) }}>
        <div className="flex items-baseline justify-between gap-3 text-[13px] font-medium">
          <dt>What you pay</dt>
          <dd className="font-mono font-semibold tabular-nums">{pay ?? "-"}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-[13px] font-medium">
          <dt>{getLabel}</dt>
          <dd className="font-mono text-[20px] font-bold leading-tight tabular-nums">{get ?? "-"}</dd>
        </div>
        {getNote ? <p className="text-[12px] font-medium leading-snug">{getNote}</p> : null}
      </dl>

      <button
        type="button"
        data-testid="call-button"
        disabled={!canCall}
        onClick={onCall}
        className={cn("mt-4 flex min-h-14 w-full items-center justify-center rounded-2xl px-3 py-2 text-center text-[16px] font-bold leading-tight transition-opacity disabled:cursor-not-allowed", ring)}
        style={canCall ? { background: INK, color: "var(--color-up)" } : { background: soft(18), color: INK }}
      >
        {button}
      </button>
      {after}

      <p data-testid="how-it-pays" className="mt-3 text-center text-[12px] font-medium leading-snug">
        {howItPays}
      </p>
      {notes}
    </Tile>
  );
}

/** A soft box on the green panel, for a note above or under the sides. */
export function PanelNote({ children, testId, role }: { children: React.ReactNode; testId?: string; role?: string }) {
  return (
    <div data-testid={testId} role={role} className="w-full rounded-2xl px-3 py-2 text-[12px] font-semibold leading-snug" style={{ background: soft(12) }}>
      {children}
    </div>
  );
}
