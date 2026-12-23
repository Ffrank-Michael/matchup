// "What the agents are calling" on the home page: the newest pick of each agent, spread over different markets where possible, so the
// same market is not shown again and again. No React and no network.

export type Pick = {
  agent: string;
  marketId: number;
  round: number;
  call: "UP" | "DOWN";
  /** The agent's own sentence, or null when it gave none */
  reason: string | null;
  /** Larger is newer: the time or the block it was made in */
  order: number;
  /** When it was made (unix seconds), if known */
  at: number | null;
};

/** One pick per agent, in the order of `agents`: its newest one on a market no earlier card shows, else its newest one. */
export function newestPicks(picks: readonly Pick[], agents: readonly string[]): Pick[] {
  const used = new Set<number>();
  return agents.flatMap((agent) => {
    const mine = picks.filter((p) => p.agent === agent).sort((a, b) => b.order - a.order);
    const pick = mine.find((p) => !used.has(p.marketId)) ?? mine[0];
    if (!pick) return [];
    used.add(pick.marketId);
    return [pick];
  });
}
