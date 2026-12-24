"use client";

import * as React from "react";

import { AGENTS, type AgentKey, type AgentLive } from "@/lib/agents";
import { withGuideCalls } from "@/lib/guide-merge";
import type { Market } from "@/lib/markets";
import { noteOf, useAgentNotes } from "@/lib/use-agent-notes";
import { useGuideCalls } from "@/lib/use-guide-calls";
import { NETWORK, useAgentStats, type Round } from "@/onchain";
import { useChainLog } from "@/onchain/useChainLog";

/**
 * The four agents on one market: each one's call for the open round, its reason and its record. `loading` is true until everything
 * that could hold a call has been read, so the page says "Loading" and not that an agent has no pick.
 */
export function useMarketAgents(market: Market, openRound: number | null, roundsByMarket: Record<number, Round[]> | null): { agents: Partial<Record<AgentKey, AgentLive>>; loading: boolean } {
  const log = useChainLog();
  const chain = useAgentStats(roundsByMarket, () => openRound, market.id);
  // The AI agents' one-sentence reasons for that round (or that the AI could not decide), from the runner's notes.
  const notes = useAgentNotes(market.id, openRound === null ? [] : [openRound]);
  // The guide calls: every agent's call on every round, made whether or not anyone plays (no money, nothing on chain).
  const guide = useGuideCalls(market.id, openRound);
  const loading = openRound === null || log === null || (NETWORK === "mainnet" && guide === null);
  const agents = React.useMemo(() => {
    const out = { ...chain };
    if (openRound === null) return out;
    for (const a of AGENTS) {
      if (!a.ai) continue;
      const n = noteOf(notes, openRound, a.key);
      // the reason goes with the call the chain shows (the note is written a moment after the call lands)
      if (n?.s === "called") {
        if (out[a.key]?.call === n.c) out[a.key] = { ...out[a.key], reason: n.t, ruleReason: n.src === "rule" };
      } else if (n?.s === "skipped" && !out[a.key]?.call) out[a.key] = { ...out[a.key], skipped: true };
    }
    return withGuideCalls(out, guide);
  }, [chain, notes, openRound, guide]);
  return { agents, loading };
}
