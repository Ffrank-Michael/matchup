// The one big market at the top of the home page: which markets take turns there. No React and no network, so it can be tested.

export const BIG_MARKETS = 4;
export const TURN_MS = 6000;

type Item = { key: string; group: string };

/** Different subjects first (Crypto, then AI), so two coins do not follow each other; inside that, the order given. */
function varied<T extends Item>(items: readonly T[]): T[] {
  const seen = new Map<string, number>();
  return items
    .map((item, i) => {
      const nth = seen.get(item.group) ?? 0;
      seen.set(item.group, nth + 1);
      return { item, nth, i };
    })
    .sort((a, b) => a.nth - b.nth || a.i - b.i)
    .map((x) => x.item);
}

/** Real World and Local in turns, each market once. When one of the two runs out, the other fills the places. */
export function takeTurns<T extends Item>(world: readonly T[], local: readonly T[], max = BIG_MARKETS): T[] {
  const left = [varied(world), varied(local)];
  const out: T[] = [];
  const next = (from: T[]) => {
    while (from.length) {
      const item = from.shift()!;
      if (!out.some((x) => x.key === item.key)) return out.push(item);
    }
    return 0;
  };
  for (let turn = 0; out.length < max; turn = 1 - turn) if (!next(left[turn]) && !next(left[1 - turn])) break;
  return out;
}

/** The first sentence of a rule: the big market has room for one. */
export const firstSentence = (text: string) => /^.*?\.(?=\s|$)/.exec(text)?.[0] ?? text;
