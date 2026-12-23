"use client";

import { useQuery } from "@tanstack/react-query";

import type { AgentKey } from "./agents";

/** What an AI agent said about one round: its one-sentence reason ("called"), or that it could not decide ("skipped"). */
export type AgentNote = { r: number; a: AgentKey; s: "called" | "skipped"; c: "UP" | "DOWN" | null; t: string; src: "ai" | "rule" };

export const AI_NOTE_LABEL = "AI agent note";

/** One market's notes for some rounds, as a query: the home page reads several markets at once (lib/use-market-agents.ts). */
export function agentNotesQuery(marketId: number, rounds: ReadonlyArray<number>) {
  const list = [...new Set(rounds.filter((r) => Number.isInteger(r) && r >= 0))].sort((a, b) => a - b).slice(-8);
  return {
    queryKey: ["agentNotes", marketId, list.join(",")],
    enabled: list.length > 0,
    refetchInterval: 8_000,
    staleTime: 4_000,
    queryFn: async (): Promise<AgentNote[]> => {
      const res = await fetch(`/api/agent-notes?market=${marketId}&rounds=${list.join(",")}`, { cache: "no-store" });
      if (!res.ok) return [];
      const body = (await res.json()) as { notes?: AgentNote[] };
      return Array.isArray(body.notes) ? body.notes : [];
    },
  };
}

/** The notes of the given rounds of one market, keyed "round:agent". Read from the site's own route every few seconds. */
export function useAgentNotes(marketId: number, rounds: ReadonlyArray<number>): Map<string, AgentNote> {
  const { data } = useQuery(agentNotesQuery(marketId, rounds));
  return new Map((data ?? []).map((n) => [`${n.r}:${n.a}`, n]));
}

export const noteOf = (notes: Map<string, AgentNote> | undefined, round: number, agent: string): AgentNote | undefined => notes?.get(`${round}:${agent}`);
