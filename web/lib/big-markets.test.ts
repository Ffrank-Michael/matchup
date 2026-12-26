// The two cards at the top of the home page, and the time left in the lists.  Run:  node --test lib/big-markets.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { homeTurns, TURN_MS } from "./big-markets.ts";
import { HOME_FIRST, HOME_LAST } from "./market-list.ts";
import { isPrice, previewsNow } from "./previews.ts";
import { timeLeft, timeLeftWords } from "./time-left.ts";

const src = fs.readFileSync(path.resolve(import.meta.dirname, "..", "components", "kairo", "big-market.tsx"), "utf8");
type M = { key: string; topic: string; local: boolean; price?: boolean };
const PRICES = { BTC: 47_000, ETH: 1_500, SOL: 59, HYPE: 68, XRP: 0.77, PAXG: 3_600, XAG: 42.66, EUR: 1.067, GBP: 1.277, JPY: 0.00617, USDC_SUPPLY: 68.7e9 };
const onDay = (iso: string): M[] => previewsNow(Date.parse(iso) / 1000, PRICES).map((p) => ({ key: p.key, topic: p.topic, local: p.where === "local", price: isPrice(p) }));
const keys = (turns: M[][]) => turns.map((t) => t.map((c) => c.key));
/** Never two Local side by side, never the same topic side by side or in the next turn, football in at most one turn in five, also when it starts again */
function check(turns: M[][], all: M[], what: string) {
  const calm = (list: M[]) => new Set(list.filter((c) => c.topic !== "Football").map((c) => c.key));
  assert.deepEqual(calm(turns.flat()), calm(all), `${what}: every market gets its turn, football as far as there is room`);
  const football = turns.flatMap((t, i) => (t.some((c) => c.topic === "Football") ? [i] : []));
  football.forEach((t, i) => assert.ok(football.length < 2 || (i ? t - football[i - 1] : t + turns.length - football.at(-1)!) >= 5, `${what}: football in turn ${t + 1}`));
  turns.forEach((t, i) => {
    assert.equal(t.length, 2, what);
    assert.ok(!(t[0].local && t[1].local), `${what}: two Local in turn ${i + 1}`);
    assert.notEqual(t[0].topic, t[1].topic, `${what}: turn ${i + 1}`);
    assert.ok(!(t[0].price && t[1].price), `${what}: two prices in turn ${i + 1}`);
    for (const next of turns[(i + 1) % turns.length]) assert.ok(!t.some((c) => c.topic === next.topic), `${what}: ${next.topic} in turns ${i + 1} and ${i + 2}`);
  });
}

test("the first turns are the chosen ones", () => {
  assert.deepEqual(keys(homeTurns(onDay("2026-12-24T10:00:00Z"), HOME_FIRST, HOME_LAST)).slice(0, 6), [
    ["bitcoin", "google-or-openai"],
    ["real-madrid-or-barcelona", "euro-or-dollar"],
    ["wizkid-or-davido", "eth-or-sol"],
    ["avengers-doomsday-900", "tinubu-or-obi-lagos"],
    ["gold-or-silver", "elon-musk-posts"],
    ["sp-500", "anthropic-or-openai"],
  ]);
});

test("the four chosen markets are in the first eight turns", () => {
  const early = keys(homeTurns(onDay("2026-12-25T10:00:00Z"), HOME_FIRST, HOME_LAST)).slice(0, 8).flat();
  for (const key of ["euro-or-dollar", "gold-or-silver", "real-madrid-or-barcelona", "sp-500"]) assert.ok(early.includes(key), key);
});

test("Gold or Silver and Euro or Dollar are in the first six turns on every day, and never beside another price market", () => {
  for (let now = Date.parse("2026-12-24T10:00:00Z"); now < Date.parse("2027-04-01T00:00:00Z"); now += 43_201_000) {
    const day = new Date(now).toISOString();
    const turns = homeTurns(onDay(day), HOME_FIRST, HOME_LAST);
    assert.ok(turns.every((t) => t.filter((c) => c.price).length < 2), day);
    for (const key of ["gold-or-silver", "euro-or-dollar"]) {
      const shown = turns.filter((t) => t.some((c) => c.key === key));
      assert.ok(turns.slice(0, 6).includes(shown[0]), `${key} ${day}`);
      for (const t of shown) assert.ok(t.filter((c) => c.price).length === 1, `${key} ${day}`);
    }
  }
});

test("US unemployment comes near the end, after every other Local market", () => {
  const turns = homeTurns(onDay("2026-12-24T10:00:00Z"), HOME_FIRST, HOME_LAST);
  const at = (key: string) => turns.findIndex((t) => t.some((c) => c.key === key));
  // a Local market comes in every third turn, so the last new one can be four turns from the end, before the first Local one comes again
  assert.ok(at("us-jobs") >= turns.length - 4, String(at("us-jobs")));
  for (const c of turns.flat().filter((x) => x.local && x.key !== "us-jobs")) assert.ok(at(c.key) < at("us-jobs"), c.key);
});

test("every market gets its turn, no topic comes twice, and about one card in six is Local, on every day until the first list runs out", () => {
  for (let now = Date.parse("2026-12-24T10:00:00Z"); now < Date.parse("2027-01-30T00:00:00Z"); now += 43_201_000) {
    const day = new Date(now).toISOString();
    const all = onDay(day);
    const turns = homeTurns(all, HOME_FIRST, HOME_LAST);
    check(turns, all, day);
    if (now < Date.parse("2027-01-14T00:00:00Z")) {
      const cards = turns.flat();
      const share = cards.filter((c) => c.local).length / cards.length;
      assert.ok(share > 0.12 && share < 0.2, `${day}: ${share}`);
    }
  }
});

test("a list that has run out, one side only or one topic only still works", () => {
  for (let now = Date.parse("2027-01-30T00:00:00Z"); now < Date.parse("2027-04-01T00:00:00Z"); now += 43_201_000) {
    const all = onDay(new Date(now).toISOString());
    const turns = homeTurns(all, HOME_FIRST, HOME_LAST);
    const calm = (list: M[]) => new Set(list.filter((c) => c.topic !== "Football").map((c) => c.key));
    assert.deepEqual(calm(turns.flat()), calm(all)); // football has at most one turn in five
    assert.ok(turns.every((t) => t.length === 2 && t[0].key !== t[1].key && !(t[0].local && t[1].local)));
  }
  const one = (key: string, topic: string, local = false): M => ({ key, topic, local });
  assert.deepEqual(homeTurns([]), []);
  assert.deepEqual(keys(homeTurns([one("a", "AI")])), [["a"]]);
  assert.deepEqual(keys(homeTurns([one("a", "AI"), one("b", "AI")])), [["a", "b"]]);
  assert.ok(homeTurns([one("a", "AI", true), one("b", "Film", true)]).every((t) => t.length === 1)); // only Local left: one at a time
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
