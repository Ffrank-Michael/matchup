// The two cards at the top of the home page: which Real World and Local markets take turns there. No React and no network, so it can
// be tested.
export const TURN_MS = 6000;

/**
 * `topic` is what the card says (Football, Crypto ...), `kind` is finer: coin prices and other crypto are two kinds. Side by side the
 * topics differ, and never two that ask about a `price`; from one turn to the next the kinds differ.
 */
type Item = { key: string; topic: string; kind: string; local: boolean; price?: boolean };

/** One card in six is Local: one in every third turn, never in the first. */
const localTurn = (t: number) => t > 0 && t % 3 === 0;

type Plan<T> = { turns: T[][]; broken: number };

function plan<T extends Item>(items: readonly T[], first: readonly (readonly [string, string])[], last: readonly string[], count: number): Plan<T> {
  const used = new Map<string, number>(items.map((i) => [i.key, 0]));
  const both = items.some((i) => i.local) && items.some((i) => !i.local);
  const find = (key: string | undefined) => items.find((i) => i.key === key && !used.get(i.key));
  const turns: T[][] = [];
  let broken = 0;

  for (let t = 0; t < count; t++) {
    const wish = (first[t] ?? []).map(find);
    const cards: (T | undefined)[] = [wish[0], wish[1]];
    cards.forEach((c) => c && used.set(c.key, 1));
    // the Local card is on the right in one turn and on the left in the next one that has it
    const localSide = !both ? -1 : localTurn(t) ? (t % 2 ? 1 : 0) : -1;
    const near = [...(turns[t - 1] ?? []), ...(t === count - 1 ? (turns[0] ?? []) : [])];
    const before = near.map((n) => n.topic);
    // the Local place first: there are fewer Local markets to choose from
    for (const side of localSide === 1 ? [1, 0] : [0, 1]) {
      if (cards[side]) continue;
      const beside = cards[1 - side];
      const wantLocal = both && (side === localSide || (localSide >= 0 && beside !== undefined && !beside.local && !cards.some((c) => c?.local)));
      const open = items.filter((i) => i.key !== beside?.key && (!both || i.local === wantLocal) && !(i.local && beside?.local));
      const left = new Map<string, number>();
      for (const i of open) if (!used.get(i.key)) left.set(i.kind, (left.get(i.kind) ?? 0) + 1);
      // two prices side by side is the worst: rather show another market once more
      const wrong = (i: T) => (i.price && beside?.price ? 4 : i.topic === beside?.topic ? 2 : 0) + (near.some((n) => n.kind === i.kind) ? 1 : 0);
      let best: T | undefined;
      let least = Infinity;
      open.forEach((i, order) => {
        // no repeat of a topic, then the ones shown least, then those in `last` after the others, then the kind with the most still to come, then the order given
        const cost = wrong(i) * 1e6 + used.get(i.key)! * 1e4 + (last.includes(i.key) ? 5_000 : 0) + (before.includes(i.topic) ? 150 : 0) - (left.get(i.kind) ?? 0) * 100 + order;
        if (cost < least) [best, least] = [i, cost];
      });
      if (!best) continue;
      broken += wrong(best);
      used.set(best.key, used.get(best.key)! + 1);
      cards[side] = best;
    }
    turns.push(cards.filter((c): c is T => c !== undefined));
  }
  return { turns, broken: broken * 100 + [...used.values()].filter((n) => !n).length * 1000 };
}

/**
 * The turns of the two cards: each turn has one or two markets, `first` comes first and `last` near the end. Every market gets its turn, about five in six are
 * Real World, two Local ones are never together, and no topic is side by side or comes back in the next turn, also from the last turn
 * to the first. When few markets are left and that is not possible, it comes as near as it can.
 */
export function homeTurns<T extends Item>(items: readonly T[], first: readonly (readonly [string, string])[] = [], last: readonly string[] = []): T[][] {
  if (!items.length) return [];
  if (items.length === 1) return [[items[0]]];
  const locals = items.filter((i) => i.local).length;
  const world = items.length - locals;
  const least = locals && world ? Math.max(3 * locals + 1, Math.ceil(items.length / 2)) : world ? Math.ceil(world / 2) : locals;
  let best: Plan<T> | null = null;
  for (let count = least; count <= least + 8; count++) {
    const p = plan(items, first, last, count);
    if (!best || p.broken < best.broken) best = p;
    if (!p.broken) break;
  }
  return best!.turns;
}
