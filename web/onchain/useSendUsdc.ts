/**
 * onchain/useSendUsdc.ts
 * "Send" in the wallet menu: moves USDC from a connected browser wallet to another address on Arc. It is one plain USDC transfer.
 * It never asks for a USDC permission, a private key or a recovery phrase, and the wallet's own app confirms every transfer.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { usePublicClient, useWriteContract } from "wagmi";

import { OWN_CONTRACTS } from "@/lib/own-contracts";
import { checkWalletSend, feeFromGas, transferArgs } from "@/lib/wallet-send";
import { ERC20_ABI } from "./abi";
import { USDC_ADDRESS } from "./chains";
import { explainError } from "./errors";
import { activeChain, useEnsureNetwork } from "./wagmiConfig";

const usdc = { address: USDC_ADDRESS, abi: ERC20_ABI, functionName: "transfer" } as const;

export type SendPhase = "idle" | "checking" | "wallet" | "sending" | "done" | "failed";

/** The network fee of a transfer now, in USDC units. null while unknown (then more is kept back). `to` and `amount` must be checked. */
export function useSendFee(from: `0x${string}`, to: string, amount: string, ready: boolean): bigint | null {
  const client = usePublicClient({ chainId: activeChain.id });
  const { data } = useQuery({
    queryKey: ["sendFee", activeChain.id, from, to.trim().toLowerCase(), amount],
    enabled: ready && !!client,
    staleTime: 20_000,
    retry: 1,
    queryFn: async () => {
      const [gas, price] = await Promise.all([client!.estimateContractGas({ ...usdc, args: transferArgs(to, amount), account: from }), client!.getGasPrice()]);
      return feeFromGas(gas, price);
    },
  });
  return data ?? null;
}

export function useSendUsdc(from: `0x${string}`) {
  const client = usePublicClient({ chainId: activeChain.id });
  const queryClient = useQueryClient();
  const { ensureNetwork } = useEnsureNetwork();
  const { mutateAsync: write } = useWriteContract();
  const [phase, setPhase] = useState<SendPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);

  const reset = useCallback(() => {
    setPhase("idle");
    setError(null);
    setTxHash(null);
  }, []);

  /** Asks the wallet for exactly the transfer the visitor just reviewed. Everything is checked again first, with a fresh balance. */
  const send = useCallback(
    async (to: string, amount: string) => {
      reset();
      const stop = (message: string) => {
        setError(message);
        setPhase("failed");
      };
      if (!client) return stop("Could not reach Arc. Nothing was sent.");
      setPhase("checking");
      let sent = false;
      try {
        await ensureNetwork();
        const balance = await client.readContract({ address: USDC_ADDRESS, abi: ERC20_ABI, functionName: "balanceOf", args: [from] });
        const check = (fee: bigint) => checkWalletSend({ to, amount, own: from, balance, fee, blocked: OWN_CONTRACTS });
        const early = check(0n); // the address and the amount, before the network is asked for the fee
        if (early) return stop(early);
        const args = transferArgs(to, amount);
        // the estimate also fails here, before the wallet opens, when the transfer itself would be refused
        const [gas, price] = await Promise.all([client.estimateContractGas({ ...usdc, args, account: from }), client.getGasPrice()]);
        const problem = check(feeFromGas(gas, price));
        if (problem) return stop(problem);
        setPhase("wallet");
        const hash = await write({ ...usdc, args, account: from, chainId: activeChain.id });
        sent = true;
        setTxHash(hash);
        setPhase("sending");
        const receipt = await client.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") return stop("The transfer did not go through. Only the network fee was taken.");
        setPhase("done");
      } catch (e) {
        stop(sent ? "The transfer was sent, but Arc has not confirmed it yet. Look at the transaction before you try again." : explainError(e).message);
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["usdc"] });
      }
    },
    [client, ensureNetwork, from, queryClient, reset, write],
  );

  return { send, reset, phase, error, txHash, busy: phase === "checking" || phase === "wallet" || phase === "sending" };
}
