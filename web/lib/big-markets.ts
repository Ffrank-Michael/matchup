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

/**
 * The items in the order they were given, as far as possible: each place takes the first one that has another topic than the place
 * before it and still leaves a way to finish without a repeat, also from the last place back to the first.
 */
function inOrder<T extends Item>(items: readonly T[]): T[] {
  const left = [...items];
  const out: T[] = [];
  const canFinish = (rest: readonly T[], before: string, start: string) =>
    [...groupsOf(rest)].every(([group, all]) => all.length <= Math.ceil((rest.length - (group === before ? 1 : 0) - (group === start ? 1 : 0)) / 2));
  while (left.length) {
    const ok = left.findIndex((x, i) => x.group !== out.at(-1)?.group && canFinish(left.filter((_, j) => j !== i), x.group, (out[0] ?? x).group));
    out.push(...left.splice(Math.max(0, ok), 1));
  }
  return out;
}

/** `n` turns, in the order given: every item at least once and never the same topic twice in a row, also from the last back to the first. */
export function spread<T extends Item>(items: readonly T[], n: number): T[] {
  if (!items.length) return [];
  // the whole round again and again, when it can stop at `n` without a repeat
  if (fits(items, items.length)) {
    const round = inOrder(items);
    const end = round[(n - 1) % round.length];
    if (end.group !== round[0].group || round.length === 1) return Array.from({ length: n }, (_, i) => round[i % round.length]);
  }
  // else fill up with repeats, always from the topic that has the fewest turns
  const groups = [...groupsOf(items).values()].map((all) => ({ all, turns: all.length }));
  const more: T[] = [];
  while (items.length + more.length < n) {
    const g = groups.reduce((a, c) => (c.turns < a.turns ? c : a));
    more.push(g.all[g.turns++ % g.all.length]);
  }
  return inOrder([...items, ...more]);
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
