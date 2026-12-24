// The two cards at the top of the home page: which Real World and Local markets take turns there. No React and no network, so it can
// be tested.
export const TURN_MS = 6000;

type Item = { key: string; group: string };

const groupsOf = <T extends Item>(items: readonly T[]) => {
  const groups = new Map<string, T[]>();
  for (const i of items) groups.set(i.group, [...(groups.get(i.group) ?? []), i]);
  return groups;
};

/** Can `items` fill `n` turns in a circle without the same topic twice in a row (repeating some to fill up)? */
function fits(items: readonly Item[], n: number): boolean {
  const sizes = [...groupsOf(items).values()].map((g) => g.length);
  if (sizes.length < 2) return true; // one topic only: nothing to choose
  return n >= items.length && Math.max(...sizes) <= Math.floor(n / 2) && (sizes.length > 2 || n % 2 === 0);
}

/** `n` turns with every item at least once and never the same topic twice in a row, also from the last turn back to the first. */
export function spread<T extends Item>(items: readonly T[], n: number): T[] {
  if (!items.length) return [];
  const groups = [...groupsOf(items).values()].map((all) => ({ all, turns: [...all] }));
  // fill up with repeats, always from the topic that has the fewest turns
  for (let count = items.length; count < n; count++) {
    const g = groups.reduce((a, b) => (b.turns.length < a.turns.length ? b : a));
    g.turns.push(g.all[g.turns.length % g.all.length]);
  }
  // the biggest topic takes every other place, the next ones the places left over
  const line = groups.sort((a, b) => b.turns.length - a.turns.length).flatMap((g) => g.turns);
  const out: T[] = new Array(line.length);
  let at = 0;
  for (const item of line) {
    out[at] = item;
    at += 2;
    if (at >= line.length) at = 1;
  }
  return out;
}

/** The turns of both cards: the same number for each, so one count and one set of arrows fit both. A side without markets is empty. */
export function turnsOf<T extends Item>(world: readonly T[], local: readonly T[]): { world: T[]; local: T[]; count: number } {
  let count = Math.max(world.length, local.length);
  const most = 2 * count + 2;
  while (count > 0 && count < most && !(fits(world, count) && fits(local, count))) count++;
  return { world: spread(world, count), local: spread(local, count), count };
}

/** On a phone there is room for one card: Real World, Local, Real World ... */
export const oneByOne = <T>(world: readonly T[], local: readonly T[]): T[] =>
  Array.from({ length: Math.max(world.length, local.length) }, (_, i) => [world[i], local[i]].filter((x): x is T => x !== undefined)).flat();
