/**
 * onchain/useEvents.ts
 * Reads the Real World and Local markets (contracts/EventMarket.sol) and this wallet's calls in them.
 * Where there is no such contract (EVENT_ADDRESSES is null, as on mainnet) nothing is read and everything stays null.
 *   terms   the texts and times: they never change, so a market is read once
 *   live    the status and the YES chance, every 10 seconds
 */
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { usePublicClient } from "wagmi";

import { STATUSES, TOPICS, type EventInfo, type EventLive } from "@/lib/events";
import { NETWORK } from "./env";
import { EVENT_ABI } from "./eventAbi";
import { EVENT_ADDRESSES } from "./eventAddresses";
import { usePlayer } from "./usePlayer";

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;
const LIVE_MS = 10_000;
export const EVENT_CONTRACT = EVENT_ADDRESSES[NETWORK];

export type EventRow = EventInfo & EventLive;
export type EventPosition = { id: number; stake: bigint; shares: bigint; yes: boolean; claimed: boolean; claimable: bigint };

export function useEvents(): { events: EventRow[] | null; failed: boolean } {
  const client = usePublicClient();
  const count = useQuery({
    queryKey: ["eventCount", EVENT_CONTRACT],
    enabled: !!client && !!EVENT_CONTRACT,
    refetchInterval: 60_000,
    queryFn: async () => Number(await client!.readContract({ address: EVENT_CONTRACT!, abi: EVENT_ABI, functionName: "marketCount" })),
  });
  const n = count.data ?? 0;
  const terms = useQuery({
    queryKey: ["eventTerms", EVENT_CONTRACT, n],
    enabled: !!client && !!EVENT_CONTRACT && n > 0,
    staleTime: Infinity,
    queryFn: async (): Promise<EventInfo[]> => {
      const all = await client!.multicall({
        contracts: Array.from({ length: n }, (_, id) => ({ address: EVENT_CONTRACT!, abi: EVENT_ABI, functionName: "getMarket", args: [BigInt(id)] }) as const),
        allowFailure: false,
        multicallAddress: MULTICALL3,
      });
      return all.map(([t, s], id) => ({
        id, question: t.question, rules: t.rules, source: t.source, topic: TOPICS[t.topic], byFeed: t.settlement === 0,
        lockTime: t.lockTime, resultTime: t.resultTime, deadline: t.deadline, maxStake: t.maxStake,
        liquidity: s.liquidity, // set once, when the market is created
      }));
    },
  });
  const live = useQuery({
    queryKey: ["eventLive", EVENT_CONTRACT, n],
    enabled: !!client && !!EVENT_CONTRACT && n > 0,
    refetchInterval: LIVE_MS,
    queryFn: async (): Promise<EventLive[]> => {
      const ids = Array.from({ length: n }, (_, id) => BigInt(id));
      const contract = { address: EVENT_CONTRACT!, abi: EVENT_ABI } as const;
      const [status, price] = await Promise.all([
        client!.multicall({ contracts: ids.map((id) => ({ ...contract, functionName: "currentStatus", args: [id] }) as const), allowFailure: false, multicallAddress: MULTICALL3 }),
        client!.multicall({ contracts: ids.map((id) => ({ ...contract, functionName: "yesPrice", args: [id] }) as const), allowFailure: false, multicallAddress: MULTICALL3 }),
      ]);
      return ids.map((_, i) => ({ status: STATUSES[status[i]], yes: Number(price[i]) / 1e18 }));
    },
  });
  const events = useMemo(() => {
    if (count.data === 0) return [];
    return terms.data && live.data ? terms.data.map((t, i) => ({ ...t, ...live.data[i] })) : null;
  }, [count.data, terms.data, live.data]);
  return { events, failed: events === null && (count.isError || terms.isError || live.isError) };
}

/** This wallet's calls, newest market first. null while they are being read, or with no wallet. */
export function useEventPositions(marketCount: number): EventPosition[] | null {
  const client = usePublicClient();
  const { address } = usePlayer();
  const { data } = useQuery({
    queryKey: ["eventPositions", EVENT_CONTRACT, address, marketCount],
    enabled: !!client && !!EVENT_CONTRACT && !!address && marketCount > 0,
    refetchInterval: LIVE_MS,
    queryFn: async (): Promise<EventPosition[]> => {
      const ids = Array.from({ length: marketCount }, (_, id) => BigInt(id));
      const contract = { address: EVENT_CONTRACT!, abi: EVENT_ABI } as const;
      const [mine, due] = await Promise.all([
        client!.multicall({ contracts: ids.map((id) => ({ ...contract, functionName: "positions", args: [id, address!] }) as const), allowFailure: false, multicallAddress: MULTICALL3 }),
        client!.multicall({ contracts: ids.map((id) => ({ ...contract, functionName: "claimable", args: [id, address!] }) as const), allowFailure: false, multicallAddress: MULTICALL3 }),
      ]);
      return ids
        .map((_, i) => ({ id: i, stake: mine[i][0], shares: mine[i][1], yes: mine[i][2], claimed: mine[i][3], claimable: due[i][0] }))
        .filter((p) => p.stake > 0n)
        .reverse();
    },
  });
  return data ?? null;
}

const NOBODY = "0x0000000000000000000000000000000000000001" as const;

/** What a call would get right now, straight from the contract. Without a wallet it is worked out for a wallet with no calls. */
export function useEventQuote(id: number, yes: boolean, amount: bigint | null) {
  const client = usePublicClient();
  const { address } = usePlayer();
  return useQuery({
    queryKey: ["eventQuote", EVENT_CONTRACT, id, yes, String(amount), address],
    enabled: !!client && !!EVENT_CONTRACT && amount !== null,
    refetchInterval: 5_000,
    retry: 1,
    queryFn: async () => {
      const [shares, , newPrice] = await client!.readContract({
        address: EVENT_CONTRACT!, abi: EVENT_ABI, functionName: "quoteCall", args: [BigInt(id), address ?? NOBODY, yes, amount!],
      });
      return { shares, newChance: Number(newPrice) / 1e18 };
    },
  });
}
