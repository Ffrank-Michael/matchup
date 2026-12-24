// The two cards at the top of the home page, and the time left in the lists.  Run:  node --test lib/big-markets.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { oneByOne, spread, TURN_MS, turnsOf } from "./big-markets.ts";
import { groupOf, homeOrder, previewsNow } from "./previews.ts";
import { timeLeft, timeLeftWords } from "./time-left.ts";

const src = fs.readFileSync(path.resolve(import.meta.dirname, "..", "components", "kairo", "big-market.tsx"), "utf8");
type M = { key: string; group: string };
const make = (sizes: number[]): M[] => sizes.flatMap((n, g) => Array.from({ length: n }, (_, i) => ({ key: `${g}-${i}`, group: `g${g}` })));
/** Never the same topic twice in a row, also when it starts again */
const noRepeat = (list: M[], what: string) => list.forEach((x, i) => assert.notEqual(x.group, list[(i + 1) % list.length].group, `${what}: place ${i + 1}`));

test("every market gets its turn, both cards have the same number of turns, and no topic comes twice in a row", () => {
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 5; b++) for (let c = 0; c <= 3; c++) for (const local of [[1, 1], [3, 1], [5, 4, 2], [2, 2, 1]]) {
    const world = make([a, b, c].filter(Boolean)), loc = make(local);
    const t = turnsOf(world, loc);
    const what = `${[a, b, c]} | ${local}`;
    assert.equal(t.world.length, t.count, what);
    assert.equal(t.local.length, t.count, what);
    for (const [turns, all] of [[t.world, world], [t.local, loc]] as const) {
      assert.deepEqual(new Set(turns.map((x) => x.key)), new Set(all.map((x) => x.key)), what);
      noRepeat(turns, what);
    }
  }
});

test("nothing there, one side only, or one topic only still works", () => {
  assert.deepEqual(turnsOf([], []), { world: [], local: [], count: 0 });
  assert.equal(turnsOf(make([1, 1]), []).local.length, 0);
  assert.equal(turnsOf(make([3]), make([1])).count, 3);
  assert.deepEqual(spread([], 4), []);
  assert.deepEqual(oneByOne(["w1", "w2"], ["l1", "l2"]), ["w1", "l1", "w2", "l2"]); // phone: Real World, Local, Real World ...
  assert.deepEqual(oneByOne(["w1", "w2"], []), ["w1", "w2"]);
});

test("the real list keeps to it on every day until it is empty", () => {
  const prices = { BTC: 47_000, ETH: 1_500, SOL: 59, HYPE: 68, XRP: 0.77, PAXG: 3_600 };
  for (let now = Date.parse("2026-12-24T10:00:00Z") / 1000; now < Date.parse("2027-04-20T00:00:00Z") / 1000; now += 43_201) {
    const all = homeOrder(previewsNow(now, prices)).map((p) => ({ key: p.key, group: groupOf(p), where: p.where }));
    const t = turnsOf(all.filter((p) => p.where === "real-world"), all.filter((p) => p.where === "local"));
    const day = new Date(now * 1000).toISOString();
    assert.equal(new Set([...t.world, ...t.local].map((x) => x.key)).size, all.length, day);
    noRepeat(t.world, day);
    if (new Set(t.local.map((x) => x.group)).size > 1) noRepeat(t.local, day);
  }
});

test("the home page starts with the chosen markets, and rates and US unemployment come last", () => {
  const prices = { BTC: 47_000, ETH: 1_500, SOL: 59, HYPE: 68, XRP: 0.77, PAXG: 3_600 };
  const all = homeOrder(previewsNow(Date.parse("2026-12-24T10:00:00Z") / 1000, prices)).map((p) => ({ key: p.key, group: groupOf(p), where: p.where }));
  const t = turnsOf(all.filter((p) => p.where === "real-world"), all.filter((p) => p.where === "local"));
  assert.deepEqual(t.world.slice(0, 5).map((x) => x.key), ["wizkid-or-davido", "man-united-bottom-three", "google-or-openai", "bitcoin", "arsenal-or-man-city"]);
  const local = t.local.slice(0, 11).map((x) => x.key);
  assert.equal(new Set(local).size, 11); // all of them before any comes back
  assert.equal(local[0], "nigeria-election");
  assert.deepEqual(new Set(local.slice(-4)), new Set(["nigeria-rate", "fed-rate", "bank-of-england", "us-jobs"]));
  noRepeat(t.world, "world");
  noRepeat(t.local, "local");
});

test("it waits 6 seconds, stops for a pointer, a finger and the keyboard, and stands still for less motion", () => {
  assert.equal(TURN_MS, 6000);
  assert.match(src, /const stopped = pointed \|\| focused \|\| lessMotion \|\| count < 2;/);
  assert.match(src, /if \(stopped\) return;/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  for (const t of ["onPointerEnter", "onPointerLeave", "onFocus", "onBlur", 'aria-label="Previous markets"', 'aria-label="Next markets"', "{at + 1} of {count}", "(min-width: 768px)"]) assert.ok(src.includes(t), t);
  assert.doesNotMatch(src, /useEventSend|usePlayer|useWallet/); // it only links
});

test("the time left, on screen and spoken", () => {
  assert.deepEqual([271, 18_720, 442_800, -5].map(timeLeft), ["04:31", "5h 12m", "5d 3h", "00:00"]);
  assert.deepEqual([30, 61, 7_300, 90_000].map(timeLeftWords), ["less than a minute", "1 minute", "2 hours", "1 day"]);
});
