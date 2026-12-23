"use client";

import Link from "next/link";
import * as React from "react";

import type { Agent } from "@/lib/agents";
import { GOOGLE_STATUS_TEXT } from "@/lib/circle-calls";
import { HOW_PRICES_WORK, RATIO_PRICES_ANCHOR, ratioPricesLine } from "@/lib/coin-vs-coin";
import { matchupOf, type Market } from "@/lib/markets";
import { WAITING_TEXT } from "@/lib/one-sided";
import { THIN_MARKET_NOTE, usesThinMarket } from "@/lib/price-rule";
import { APPROVAL_NOTICE, BETA_LIMIT_USDC, estimatePayout, STATUS_TEXT, useMakeCall, usdc, useUsdc, useWalletStatus } from "@/onchain";
import { usePlayer } from "@/onchain/usePlayer";

import { AgentAvatar } from "./agent-avatar";
import { CallPanel, PanelNote } from "./call-panel";

export type Side = "UP" | "DOWN";

const MAX_STAKE = BETA_LIMIT_USDC; // beta limit: 10 USDC per wallet in each round, enforced on the site (the contract itself only has the 0.10 minimum)
const QUICK = ["1", "5", "10"] as const;

/** The names on the two sides: UP and DOWN, or for Coin vs Coin the two coins (the first coin is UP on the chain). */
export function sideNames(market: Pick<Market, "kind" | "pair">): { UP: string; DOWN: string } {
  if (market.kind !== "ratio") return { UP: "UP", DOWN: "DOWN" };
  const [a, b] = market.pair.split("/");
  return { UP: a, DOWN: b };
}

/** The call panel of an Up or Down or a Coin vs Coin round: players' money against each other, matched one to one. */
export function RoundCall({
  market,
  side: pickedSide,
  onSide,
  backing,
  backingCall,
  onClearBacking,
  chain,
  onCalled,
  sharedNote,
  className,
}: {
  market: Market;
  /** The side the visitor picked (ignored while backing an agent: then the agent's side counts) */
  side: Side | null;
  onSide: (side: Side) => void;
  /** An agent the visitor chose to back, if any */
  backing: Agent | null;
  /** That agent's call on the open round; null while it has not called yet */
  backingCall: Side | null;
  onClearBacking: () => void;
  /** The market as the contract has it right now; null until read */
  chain: { nextRound: number; minStake: bigint; paused: boolean; upTotal: bigint; downTotal: bigint } | null;
  /** Called once when a call has gone through: which market and round it was for */
  onCalled: (marketId: number, roundIndex: number) => void;
  /** What a share link did (lib/share-link.ts); null when the page was not opened from one */
  sharedNote: string | null;
  className?: string;
}) {
  const [amount, setAmount] = React.useState("1");
  const names = sideNames(market);
  const ratio = market.kind === "ratio";
  const parsed = amount === "" || amount === "." ? null : Number(amount);
  const minStake = chain ? Number(chain.minStake) / 1e6 : 0.1; // the market's own minimum, read from the contract
  const tooSmall = parsed !== null && parsed < minStake;
  const tooBig = parsed !== null && parsed > MAX_STAKE;
  const { address } = usePlayer();
  const { isWrongNetwork } = useWalletStatus();
  const call = useMakeCall();
  // a Google wallet confirms in Circle's window, not "your wallet"
  const statusText: string =
    call.via === "google" && call.status in GOOGLE_STATUS_TEXT ? GOOGLE_STATUS_TEXT[call.status as keyof typeof GOOGLE_STATUS_TEXT] : STATUS_TEXT[call.status];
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

  const busy = ["checking", "approve-wallet", "approve-confirming", "call-wallet", "call-confirming"].includes(status);
  const raw = parsed !== null && !tooSmall && !tooBig && Number.isFinite(parsed) ? BigInt(Math.round(parsed * 1_000_000)) : null;
  const canCall = !!address && !isWrongNetwork && !busy && !!chain && !chain.paused && !!side && raw !== null && raw >= chain.minStake;
  const estimate = chain && side && raw !== null ? estimatePayout(side, raw, chain.upTotal, chain.downTotal) : null;
  // the approval step comes when the wallet's permission is below the call (same test as useMakeCall); until it is known, no notice
  const { allowanceRaw } = useUsdc();
  const needsApproval = !!address && allowanceRaw !== null && allowanceRaw < (raw ?? 1n);

  const button = busy
    ? statusText.replace("…", "")
    : !chain
      ? "Loading"
      : chain.paused
        ? "This market is paused"
        : backing && !side
          ? `Waiting for ${backing.name}`
          : !side
            ? `Pick ${names.UP} or ${names.DOWN}`
            : raw === null
              ? "Enter an amount"
              : !address
                ? "Connect your wallet to call"
                : isWrongNetwork
                  ? "Switch network in your wallet"
                  : `${backing ? `Back ${backing.name}: ` : ""}Call ${names[side]} for ${usdc(raw)}`;

  const nobody = chain !== null && chain.upTotal + chain.downTotal === 0n;
  // the line under a side's name: how much is on it, or what it means while nobody has called
  const line = (s: Side) => {
    const total = chain ? (s === "UP" ? chain.upTotal : chain.downTotal) : 0n;
    if (total > 0n) return `${usdc(total)} called`;
    return ratio ? "does better" : s === "UP" ? "Ends higher" : "Ends lower";
  };

  return (
    <CallPanel<Side>
      className={className}
      sides={[
        { key: "UP", name: names.UP, line: line("UP"), arrow: ratio ? undefined : "▲" },
        { key: "DOWN", name: names.DOWN, line: line("DOWN"), arrow: ratio ? undefined : "▼" },
      ]}
      side={side}
      onSide={(s) => {
        if (backing) onClearBacking(); // choosing a side yourself ends the backing
        onSide(s);
      }}
      amount={amount}
      onAmount={setAmount}
      quick={QUICK}
      amountWrong={tooSmall || tooBig}
      amountHint={tooBig ? `The most is ${MAX_STAKE} USDC per round.` : tooSmall ? `The smallest call is $${minStake.toFixed(2)}.` : `From $${minStake.toFixed(2)} to $${MAX_STAKE} per round`}
      pay={raw !== null ? usdc(raw) : null}
      get={estimate ? usdc(estimate.payout) : null}
      getNote={estimate?.kind === "refund" ? WAITING_TEXT : estimate ? "This can change until calls close." : nobody ? "Be the first to call." : null}
      button={button}
      canCall={canCall}
      onCall={() => {
        if (!side || !chain) return;
        setSent({ marketId: market.id, roundIndex: chain.nextRound });
        void call.makeCall({ marketId: market.id, round: chain.nextRound, side, amountUsdc: amount });
      }}
      off={busy}
      howItPays="Winners share the other side's money, minus a 2% fee. Nobody on the other side: money back."
      before={
        sharedNote || backing ? (
          <>
            {sharedNote ? <PanelNote testId="shared-note">{sharedNote}</PanelNote> : null}
            {backing ? (
              <span className="inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-1.5 text-[13px] font-semibold" style={{ background: "color-mix(in oklch, black 14%, transparent)" }}>
                <AgentAvatar agent={backing} size={26} />
                Backing {backing.name}
                <button type="button" onClick={onClearBacking} aria-label={`Stop backing ${backing.name}`} className="grid size-7 place-items-center rounded-full text-[13px] leading-none hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current">
                  ✕
                </button>
              </span>
            ) : null}
            {backing && !backingCall ? <p className="text-[12px] font-medium">{backing.name} has no pick for this round yet.</p> : null}
          </>
        ) : null
      }
      after={
        <>
          {status === "done" || status === "failed" ? (
            <div className="mt-2 text-center text-[12px] leading-snug" role="status">
              <p className="font-semibold">{status === "failed" ? (call.errorMessage ?? STATUS_TEXT.failed) : statusText}</p>
              {call.errorTechnical && status === "failed" ? <p className="mt-0.5 break-words text-[11px] opacity-70">{call.errorTechnical}</p> : null}
              {status === "done" && sent ? (
                <button type="button" onClick={() => onCalled(sent.marketId, sent.roundIndex)} className="font-semibold underline underline-offset-2">
                  View your call
                </button>
              ) : null}
              <button type="button" onClick={call.reset} className="ml-3 underline underline-offset-2">
                Dismiss
              </button>
            </div>
          ) : null}
          {needsApproval ? <p className="mt-3 text-[11px] leading-snug">{APPROVAL_NOTICE}</p> : null}
        </>
      }
      notes={
        <>
          {/* Coin vs Coin: one short line on where the prices come from, linking to the full paragraph on How it works */}
          {ratio ? (
            <p data-testid="ratio-prices-line" className="mt-2 text-center text-[11px] leading-snug">
              {ratioPricesLine(!!matchupOf(market.key)?.multiExchange)}{" "}
              <Link href={`/how-it-works#${RATIO_PRICES_ANCHOR}`} className="font-semibold underline underline-offset-2">
                {HOW_PRICES_WORK}
              </Link>
            </p>
          ) : null}
          {usesThinMarket(market.key) ? <ThinMarketNotice /> : null}
        </>
      }
    />
  );
}

/** SOL markets (SOL/USD and SOL vs BTC): the price is a single trade from a thin market (docs/RUNBOOK.md, "Known limits"). */
function ThinMarketNotice() {
  return (
    <p role="note" data-testid="thin-market-note" className="mt-3 rounded-2xl border-2 px-3.5 py-2.5 text-[11px] leading-snug" style={{ borderColor: "color-mix(in oklch, black 30%, transparent)" }}>
      {THIN_MARKET_NOTE}
    </p>
  );
}
