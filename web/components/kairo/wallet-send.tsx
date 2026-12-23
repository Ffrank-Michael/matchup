"use client";

import * as React from "react";

import { feeReserve, fromUnits, LARGE_SEND, maxSendable, toUnits } from "@/lib/circle-send";
import { OWN_CONTRACTS } from "@/lib/own-contracts";
import { checkWalletSend, transferArgs } from "@/lib/wallet-send";
import { txLink } from "@/onchain";
import { useSendFee, useSendUsdc } from "@/onchain/useSendUsdc";
import { activeChain } from "@/onchain/wagmiConfig";

const field = "w-full rounded-xl border border-border bg-background px-3 py-2 font-mono outline-none focus:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring";
const main = "w-full rounded-full bg-foreground px-4 py-2.5 text-[13px] font-semibold text-background hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const quiet = "rounded-full border border-border px-4 py-2 text-[12px] font-medium hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const BUSY = { checking: "Checking", wallet: "Confirm in your wallet", sending: "Sending" } as const;

/** "Send" for MetaMask, WalletConnect and other browser wallets: fill in, look at the full address and amount, then the wallet opens. */
export function WalletSend({ from, balance }: { from: `0x${string}`; balance: bigint | null }) {
  const [to, setTo] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [review, setReview] = React.useState(false);
  const { send, reset, phase, error, txHash, busy } = useSendUsdc(from);
  const check = (value: string, fee: bigint | null) => checkWalletSend({ to, amount: value, own: from, balance, fee, blocked: OWN_CONTRACTS });
  // the fee is worked out as soon as the address is fine, with the amount typed, or a small one while there is none
  const forFee = check(amount, 0n) === null ? amount : check("0.01", 0n) === null ? "0.01" : null;
  const fee = useSendFee(from, to, forFee ?? "", forFee !== null);
  const problem = check(amount, fee);
  const units = toUnits(amount);
  const explorer = txHash ? txLink(txHash) : null;
  const viewLink = explorer ? (
    <a href={explorer} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[12px] font-medium underline underline-offset-2">
      View the transaction on the explorer
    </a>
  ) : null;
  const box = "mt-3 rounded-2xl border border-border px-4 py-3";

  if (phase === "done") {
    return (
      <section className={box} role="status" data-testid="wallet-send">
        <p className="text-[13px] font-semibold">Sent {amount} USDC</p>
        <p className="mt-1 break-all font-mono text-[12px] text-muted-foreground">to {to.trim()}</p>
        {viewLink}
        <button
          type="button"
          className={`mt-3 w-full ${quiet}`}
          onClick={() => {
            reset();
            setTo("");
            setAmount("");
            setTried(false);
            setReview(false);
          }}
        >
          Send more
        </button>
      </section>
    );
  }

  if (review && (problem === null || phase !== "idle")) { // stays while a transfer is on its way, even when the balance has already gone down
    return (
      <section className={box} aria-labelledby="wallet-review-title" data-testid="wallet-send">
        <h3 id="wallet-review-title" className="text-[13px] font-semibold">Check before you send</h3>
        <dl className="mt-3 flex flex-col gap-3 text-[12px]">
          <div>
            <dt className="text-muted-foreground">Amount</dt>
            <dd data-testid="review-amount" className="font-mono text-[20px] font-semibold tabular-nums">{fromUnits(units ?? 0n)} USDC</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">To this address on {activeChain.name}</dt>
            <dd data-testid="review-address" className="mt-1 break-all rounded-xl bg-muted px-3 py-2 font-mono text-[13px]">{transferArgs(to, amount)[0]}</dd>
          </div>
        </dl>
        {units !== null && units > LARGE_SEND ? <p className="mt-3 text-[12px] font-medium">That is more than {fromUnits(LARGE_SEND)} USDC. Check the address twice.</p> : null}
        <p className="mt-3 text-[11px] text-muted-foreground">Your wallet opens next, and you confirm there. A transfer cannot be undone. The network fee is {fee !== null ? `about ${fromUnits(fee)} USDC` : "a little USDC"} on top.</p>
        {error ? <p role="alert" className="mt-2 text-[12px] text-destructive">{error}</p> : null}
        {viewLink}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy}
            className={quiet}
            onClick={() => {
              reset();
              setReview(false);
            }}
          >
            Back
          </button>
          {/* after a transfer that was sent but not confirmed yet, sending again could pay twice */}
          <button type="button" disabled={busy || txHash !== null} className={main} onClick={() => void send(to, amount)}>
            {phase === "checking" || phase === "wallet" || phase === "sending" ? BUSY[phase] : "Send"}
          </button>
        </div>
      </section>
    );
  }

  const showProblem = tried || (to.trim() !== "" && amount.trim() !== "");
  return (
    <form
      noValidate
      aria-labelledby="wallet-send-title"
      data-testid="wallet-send"
      className={box}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (problem === null) setReview(true);
      }}
    >
      <h3 id="wallet-send-title" className="text-[13px] font-semibold">Send</h3>
      <label htmlFor="wallet-send-to" className="mt-3 block text-[12px] text-muted-foreground">Send USDC to address</label>
      <input id="wallet-send-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} className={`mt-1 text-[12px] ${field}`} />
      <label htmlFor="wallet-send-amount" className="mt-3 block text-[12px] text-muted-foreground">Amount (USDC)</label>
      <div className="mt-1 flex gap-2">
        <input id="wallet-send-amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} placeholder="0.00" autoComplete="off" inputMode="decimal" className={`min-w-0 flex-1 text-[13px] tabular-nums ${field}`} />
        <button type="button" disabled={!balance} onClick={() => balance !== null && setAmount(fromUnits(maxSendable(balance, fee)))} className={quiet}>
          Max
        </button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        The network fee is paid in USDC{fee !== null ? `, about ${fromUnits(fee)} USDC` : ""}. {fromUnits(feeReserve(fee))} USDC is kept back for it.
      </p>
      {showProblem && problem ? <p role="alert" className="mt-2 text-[12px] text-destructive">{problem}</p> : null}
      <button type="submit" className={`mt-3 ${main}`}>Send</button>
      <p className="mt-2 text-[11px] text-muted-foreground">Only to an address on {activeChain.name}. You see the full address and amount before your wallet opens.</p>
    </form>
  );
}
