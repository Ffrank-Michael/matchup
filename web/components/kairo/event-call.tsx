"use client";

import * as React from "react";

import { minSharesFor, MOVED_TEXT, payoutFor, PHASE_TEXT, phaseOf, readAmount } from "@/lib/events";
import { liquidityOf, sideOdds } from "@/lib/event-odds";
import { txLink, usdc, useEventQuote, useEventSend, useWalletStatus, type EventPosition, type EventRow } from "@/onchain";
import { usePlayer } from "@/onchain/usePlayer";

import { CallPanel } from "./call-panel";

const QUICK = ["0.5", "1", "2"] as const;
type Side = "YES" | "NO";

/** The call panel of a Real World or Local market: Matchup's own vault takes the other side at the odds shown. */
export function EventCall({ event, startSide, position, nowSec, className }: { event: EventRow; startSide: Side | null; position: EventPosition | null; nowSec: number; className?: string }) {
  const [picked, setPicked] = React.useState<Side | null>(null);
  const side = picked ?? startSide;
  const yes = side === "YES";
  const [amount, setAmount] = React.useState("1");
  const { address } = usePlayer();
  const { isWrongNetwork } = useWalletStatus();
  const send = useEventSend();

  const phase = phaseOf(event.status, event.lockTime, nowSec);
  const isOpen = phase === "open";
  const already = position?.stake ?? 0n;
  const otherSide = side !== null && position !== null && position.yes !== yes;
  const { raw, problem } = readAmount(amount, event.maxStake, already);
  const quote = useEventQuote(event.id, yes, isOpen && side !== null && !otherSide && !send.busy ? raw : null);
  const q = side !== null && raw !== null && quote.data ? quote.data : null;
  const gets = q && raw !== null ? payoutFor(already + raw, (position?.shares ?? 0n) + q.shares) : null;
  const odds = sideOdds(liquidityOf(event.liquidity), event.yes);

  const button = send.busy
    ? send.text.replace("…", "")
    : !isOpen
      ? PHASE_TEXT[phase]
      : side === null
        ? "Pick YES or NO"
        : otherSide
          ? `You already called ${position.yes ? "YES" : "NO"} here`
          : problem
            ? "Enter an amount"
            : quote.isError
              ? "This call is not possible right now"
              : !q
                ? "Working it out"
                : !address
                  ? "Connect your wallet to call"
                  : `Call ${side} for ${usdc(raw!)}`;
  const canCall = !send.busy && isOpen && !otherSide && raw !== null && q !== null && !!address;
  const max = Number(event.maxStake) / 1e6;

  return (
    <CallPanel<Side>
      className={className}
      sides={[
        { key: "YES", name: "YES", line: isOpen ? odds.yes : "Calls are closed" },
        { key: "NO", name: "NO", line: isOpen ? odds.no : "Calls are closed" },
      ]}
      side={side}
      onSide={(s) => {
        if (send.done) send.reset();
        setPicked(s);
      }}
      amount={amount}
      onAmount={setAmount}
      quick={QUICK}
      amountWrong={isOpen && problem !== null}
      amountHint={isOpen && problem ? problem : `From $0.50 to $${max} per wallet in this market`}
      pay={raw !== null ? usdc(raw) : null}
      get={gets !== null ? usdc(gets) : null}
      getLabel={already > 0n ? "What you get if right, all your calls here" : undefined}
      getNote={isOpen ? MOVED_TEXT : null}
      button={button}
      canCall={canCall}
      onCall={() => {
        if (canCall) void send.placeCall(event.id, yes, raw, minSharesFor(q.shares));
      }}
      off={send.busy || !isOpen}
      howItPays="Each right share pays $1, minus 2% of your profit. Matchup's own vault takes the other side."
      after={
        send.done || send.error || (address && isOpen) ? (
          <div role="status" className="mt-2 text-center text-[12px] font-medium leading-snug">
            {send.done ? (
              <>
                <span className="font-bold">Your {side} call is in.</span> You can follow it in Your calls.{" "}
                {send.txHash ? (
                  <a href={txLink(send.txHash) ?? undefined} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                    View transaction
                  </a>
                ) : null}
              </>
            ) : (
              (send.error ?? (isWrongNetwork ? "Your wallet will ask to switch to Arc first." : "Your wallet may ask twice: first to allow this amount, then to make the call."))
            )}
          </div>
        ) : null
      }
    />
  );
}
