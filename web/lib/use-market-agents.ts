"use client";

import { useQueries } from "@tanstack/react-query";
import * as React from "react";

import { AGENTS, type AgentKey, type AgentLive } from "@/lib/agents";
import { withGuideCalls } from "@/lib/guide-merge";
import type { Market } from "@/lib/markets";
import { newestPicks, type Pick } from "@/lib/newest-picks";
import { AGENT_ADDRESSES } from "@/lib/players";
import { agentNotesQuery, noteOf, useAgentNotes } from "@/lib/use-agent-notes";
import { guideCallsQuery, useGuideCalls } from "@/lib/use-guide-calls";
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

/** The newest pick of each agent over several markets, for the home page. Only picks on rounds that can still be called. */
export function useAgentPicks(open: readonly { marketId: number; round: number }[]): { picks: Pick[]; loading: boolean } {
  const log = useChainLog();
  const mainnet = NETWORK === "mainnet";
  const guides = useQueries({ queries: open.map((o) => guideCallsQuery(o.marketId, o.round)) });
  const notes = useQueries({ queries: open.map((o) => agentNotesQuery(o.marketId, [o.round])) });
  const all: Pick[] = [];
  open.forEach(({ marketId, round }, i) => {
    for (const a of AGENTS) {
      const address = AGENT_ADDRESSES.find((x) => x.key === a.key)?.address;
      const sent = address ? log?.calls.find((c) => c.marketId === marketId && c.roundIndex === round && c.player.toLowerCase() === address) : undefined;
      const guide = guides[i]?.data?.[a.key]?.current;
      if (sent) {
        const note = notes[i]?.data?.find((n) => n.r === round && n.a === a.key && n.s === "called" && n.c === sent.side);
        all.push({ agent: a.key, marketId, round, call: sent.side, reason: note?.t ?? null, order: guide?.at ?? sent.block, at: guide?.at ?? null });
      } else if (guide?.s === "called" && guide.c) {
        all.push({ agent: a.key, marketId, round, call: guide.c, reason: guide.t || null, order: guide.at, at: guide.at });
      }
    }
  });
  const loading = open.length === 0 || log === null || (mainnet && guides.some((g) => g.data === undefined && !g.isError));
  return { picks: newestPicks(all, AGENTS.map((a) => a.key)), loading };
}
