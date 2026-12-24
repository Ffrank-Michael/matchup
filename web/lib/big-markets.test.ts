// The big market at the top of the home page, and the time left in the lists.  Run:  node --test lib/big-markets.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BIG_MARKETS, firstSentence, takeTurns, TURN_MS } from "./big-markets.ts";
import { previewsNow } from "./previews.ts";
import { timeLeft, timeLeftWords } from "./time-left.ts";

const src = fs.readFileSync(path.resolve(import.meta.dirname, "..", "components", "kairo", "big-market.tsx"), "utf8");
const m = (key: string, group = "x") => ({ key, group });
const keys = (list: { key: string }[]) => list.map((x) => x.key).join(" ");

test("Real World and Local take turns, four at most, each market once", () => {
  assert.equal(BIG_MARKETS, 4);
  assert.equal(keys(takeTurns([m("w1"), m("w2"), m("w3")], [m("l1"), m("l2"), m("l3")])), "w1 l1 w2 l2");
  assert.equal(keys(takeTurns([m("w1"), m("both")], [m("both"), m("l2")])), "w1 both l2"); // US inflation is in both lists
  assert.equal(keys(takeTurns([m("w1"), m("w2"), m("w3")], [m("l1")])), "w1 l1 w2 w3");
  assert.equal(keys(takeTurns([], [m("l1")])), "l1");
  assert.deepEqual(takeTurns([], []), []);
  // different subjects before a second coin
  assert.equal(keys(takeTurns([m("btc", "Crypto"), m("eth", "Crypto"), m("ai", "AI")], [m("us", "US"), m("us2", "US"), m("ng", "NG")])), "btc us ai ng");
});

test("on mainnet it turns between four different previews, with one sentence on how each is settled", () => {
  const all = previewsNow(Date.parse("2026-12-24T10:00:00Z") / 1000, { BTC: 47_000, ETH: 1_500, SOL: 59 });
  const of = (where: string) => all.filter((p) => p.where === where).map((p) => ({ ...p, group: where === "local" ? p.country! : p.topic }));
  assert.deepEqual(takeTurns(of("real-world"), of("local")).map((p) => p.where), ["real-world", "local", "real-world", "local"]);
  for (const p of all) {
    const s = firstSentence(p.settled);
    assert.ok(s.length <= 160 && s.endsWith("."), `${p.key}: ${s}`);
  }
});

test("it waits 6 seconds, stops for a pointer, a finger and the keyboard, and stands still for less motion", () => {
  assert.equal(TURN_MS, 6000);
  assert.match(src, /const stopped = pointed \|\| focused \|\| lessMotion \|\| count < 2;/);
  assert.match(src, /if \(stopped\) return;/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  for (const t of ["onPointerEnter", "onPointerLeave", "onFocus", "onBlur", 'aria-label="Previous market"', 'aria-label="Next market"', "{at + 1} of {count}"]) assert.ok(src.includes(t), t);
  assert.doesNotMatch(src, /useEventSend|usePlayer|useWallet/); // it only links
});

test("the time left, on screen and spoken", () => {
  assert.deepEqual([271, 18_720, 442_800, -5].map(timeLeft), ["04:31", "5h 12m", "5d 3h", "00:00"]);
  assert.deepEqual([30, 61, 7_300, 90_000].map(timeLeftWords), ["less than a minute", "1 minute", "2 hours", "1 day"]);
});
