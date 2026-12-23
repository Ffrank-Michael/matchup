/**
 * onchain/useEventSend.ts
 * Sends a call or a claim to the EventMarket contract from a browser wallet. Same steps and texts as useMakeCall: check first,
 * allow the exact amount (never more), try the call without sending, send it, wait for the receipt, refresh the screens.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { usePublicClient, useWriteContract } from "wagmi";

import { ERC20_ABI } from "./abi";
import { USDC_ADDRESS } from "./chains";
import { explainError } from "./errors";
import { EVENT_ABI } from "./eventAbi";
import { usdcRaw } from "./format";
import { EVENT_CONTRACT } from "./useEvents";
import { usePlayer } from "./usePlayer";
import { useEnsureNetwork } from "./wagmiConfig";

const GAS_RESERVE = 10_000n; // 0.01 USDC kept for network fees, as in useMakeCall

type Step = "idle" | "checking" | "allow" | "allowing" | "sign" | "sending" | "done" | "failed";
const STEP_TEXT: Record<Step, string> = {
  idle: "",
  checking: "Checking…",
  allow: "Allow the amount in your wallet",
  allowing: "Waiting for the permission…",
  sign: "Confirm in your wallet",
  sending: "Waiting for the network…",
  done: "",
  failed: "",
};

export function useEventSend() {
  const client = usePublicClient();
  const queryClient = useQueryClient();
  const { address, source } = usePlayer();
  const { ensureNetwork } = useEnsureNetwork();
  const { mutateAsync: write } = useWriteContract();
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);

  const reset = useCallback(() => {
    setStep("idle");
    setError(null);
    setTxHash(null);
  }, []);

  /** Runs one action; `body` returns the sent transaction, or a plain-words reason why nothing was sent. */
  const run = useCallback(
    async (body: (me: `0x${string}`) => Promise<{ hash: `0x${string}` } | { stop: string }>) => {
      reset();
      const stop = (message: string) => {
        setError(message);
        setStep("failed");
        return false;
      };
      if (!address || source !== "browser") return stop("Connect a browser wallet first.");
      if (!client || !EVENT_CONTRACT) return stop("These markets are not on this network yet.");
      setStep("checking");
      try {
        await ensureNetwork();
        const sent = await body(address);
        if ("stop" in sent) return stop(sent.stop);
        setTxHash(sent.hash);
        setStep("sending");
        const receipt = await client.waitForTransactionReceipt({ hash: sent.hash });
        if (receipt.status !== "success") return stop("It did not go through. Nothing was taken except the network fee.");
        setStep("done");
        return true;
      } catch (e) {
        return stop(explainError(e).message);
      } finally {
        for (const key of ["eventLive", "eventPositions", "eventQuote", "usdc"]) void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    [address, source, client, ensureNetwork, queryClient, reset],
  );

  const placeCall = useCallback(
    (id: number, yes: boolean, amount: bigint, minShares: bigint) =>
      run(async (me) => {
        const usdc = { address: USDC_ADDRESS, abi: ERC20_ABI } as const;
        const [balance, allowance] = await Promise.all([
          client!.readContract({ ...usdc, functionName: "balanceOf", args: [me] }),
          client!.readContract({ ...usdc, functionName: "allowance", args: [me, EVENT_CONTRACT!] }),
        ]);
        if (balance < amount + GAS_RESERVE) return { stop: `Your USDC balance is too low. This call needs ${usdcRaw(amount + GAS_RESERVE)} USDC, network fee included.` };
        if (allowance < amount) {
          setStep("allow");
          const hash = await write({ ...usdc, functionName: "approve", args: [EVENT_CONTRACT!, amount] });
          setStep("allowing");
          const receipt = await client!.waitForTransactionReceipt({ hash });
          if (receipt.status !== "success") return { stop: "The permission did not go through, so no call was made." };
        }
        const call = { address: EVENT_CONTRACT!, abi: EVENT_ABI, functionName: "placeCall", args: [BigInt(id), yes, amount, minShares] } as const;
        await client!.simulateContract({ ...call, account: me }); // shows a refusal before the wallet opens
        setStep("sign");
        return { hash: await write(call) };
      }),
    [run, client, write],
  );

  const claim = useCallback(
    (id: number) =>
      run(async (me) => {
        const call = { address: EVENT_CONTRACT!, abi: EVENT_ABI, functionName: "claim", args: [BigInt(id)] } as const;
        await client!.simulateContract({ ...call, account: me });
        setStep("sign");
        return { hash: await write(call) };
      }),
    [run, client, write],
  );

  return { placeCall, claim, busy: !["idle", "done", "failed"].includes(step), done: step === "done", text: STEP_TEXT[step], error, txHash, reset };
}
