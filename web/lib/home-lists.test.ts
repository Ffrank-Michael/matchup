// "Closing soon" and "What the agents are calling" on the home page.  Run:  node --test lib/home-lists.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { closingSoon, timeLeft, timeLeftWords } from "./closing-soon.ts";
import { newestPicks } from "./newest-picks.ts";

const read = (...p: string[]) => fs.readFileSync(path.resolve(import.meta.dirname, "..", ...p), "utf8");

test("every type in one list, soonest first, each coin once, closed ones gone", () => {
  const rows = [
    { key: "btc-1h", subject: "BTC", closesAt: 900 }, { key: "btc-5m", subject: "BTC", closesAt: 200 },
    { key: "event-5", subject: "event-5", closesAt: 500 }, { key: "old", subject: "event-1", closesAt: 100 }, { key: "eth-5m", subject: "ETH", closesAt: 200 },
  ];
  assert.deepEqual(closingSoon(rows, 100).map((r) => r.key), ["btc-5m", "eth-5m", "event-5"]);
});

test("the time left, on screen and spoken", () => {
  assert.deepEqual([271, 18_720, 442_800, -5].map(timeLeft), ["04:31", "5h 12m", "5d 3h", "00:00"]);
  assert.deepEqual([30, 61, 7_300, 90_000].map(timeLeftWords), ["less than a minute", "1 minute", "2 hours", "1 day"]);
});

test("the newest pick of each agent, on different markets where possible", () => {
  const p = (agent: string, marketId: number, order: number) => ({ agent, marketId, round: 1, call: "UP" as const, reason: null, order, at: null });
  const out = newestPicks([p("a", 0, 5), p("a", 1, 4), p("b", 0, 9), p("b", 2, 3), p("c", 0, 7)], ["a", "b", "c", "d"]);
  assert.deepEqual(out.map((x) => [x.agent, x.marketId]), [["a", 0], ["b", 2], ["c", 0]]); // c has only that one; d has none
});

test("the moving strip holds links only, stops for hover, focus and touch, and stands still for less motion", () => {
  const ticker = read("components", "kairo", "ticker.tsx");
  assert.doesNotMatch(ticker, /<button|onClick/);
  assert.match(ticker, /tabIndex=\{second \? -1 : undefined\}/);
  const css = read("app", "globals.css");
  for (const s of [".kairo-ticker:hover .kairo-ticker-copy", ".kairo-ticker:focus-within .kairo-ticker-copy", ".kairo-ticker[data-touched] .kairo-ticker-copy"]) assert.ok(css.includes(s), s);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.kairo-ticker-copy \{\s*animation: none;/);
});

test("previews are never in Closing soon", () => {
  assert.doesNotMatch(read("components", "kairo", "home-page.tsx"), /preview/i);
});
