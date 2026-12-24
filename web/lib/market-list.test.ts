// The list of Real World and Local markets (lib/market-list.ts).  Run:  node --test lib/market-list.test.ts
// When a market is over it only prints a warning that says which entry to delete.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { at, expiredWarnings, fullRule, lowWarnings, marketsLeft, problemsIn, TEXT_MAX } from "./market-check.ts";
import { COINS, MARKET_LIST, type Listed } from "./market-list.ts";
import { groupOf, isPreviewKey, listedPreview, PLACES, PREVIEW_KEYS, WORLD_TOPICS } from "./previews.ts";

const ART = path.resolve(import.meta.dirname, "..", "public", "art");
const NOW = Date.now() / 1000;
const get = (key: string) => MARKET_LIST.find((m) => m.key === key)!;
const THEN = at("2026-12-24T12:00Z"); // the day the first list was made, for the tests that change a market

test("every market is complete", () => {
  assert.deepEqual(MARKET_LIST.flatMap((m) => problemsIn(m, NOW)), []);
  assert.equal(new Set(PREVIEW_KEYS).size, PREVIEW_KEYS.length, "two markets have the same key");
});

test("the check finds each mistake", () => {
  const good: Listed = { ...MARKET_LIST.find((m) => typeof m.picture === "object")!, key: "a-or-b", closes: "2027-01-30T17:00Z", known: "2027-01-31T17:00Z", result: "2027-01-31T17:00Z", deadline: "2027-02-14T17:00Z" };
  assert.deepEqual(problemsIn(good, THEN), []);
  const wrong: [Partial<Listed>, RegExp][] = [
    [{ source: { name: "arena.ai", url: "" } }, /no source/],
    [{ source: { name: "arena.ai", url: "http://arena.ai/x" } }, /no source/],
    [{ source: undefined }, /no source/],
    [{ closes: "" }, /no closing time/],
    [{ closes: undefined }, /no closing time/],
    [{ tie: null }, /needs a tie rule/],
    [{ tie: " " }, /needs a tie rule/],
    [{ closes: "2027-01-31T16:30Z" }, /at least 1 hour before the answer/],
    [{ deadline: "2027-02-06T17:00Z" }, /at least 7 days/],
    [{ deadline: "2027-03-20T17:00Z" }, /at most 30 days/],
    [{ picture: { names: ["A", "A"], icon: "chip" } }, /two different names/],
    [{ trouble: "" }, /goes wrong/],
    [{ title: `${"long ".repeat(12)}?` }, /too long/],
    [{ rule: "x".repeat(990) }, /longer than 1000/],
    [{ rule: "The best odds win. A is YES, B is NO." }, /word we do not use/],
    [{ country: "Nigeria" }, /country/],
  ];
  for (const [change, says] of wrong) assert.match(problemsIn({ ...good, ...change } as Listed, THEN).join("\n"), says, JSON.stringify(change));
});

test("a market that is over gives a warning, not a failure", () => {
  const m = MARKET_LIST[0];
  assert.deepEqual(expiredWarnings(at(m.closes) - 60, [m]), []);
  assert.match(expiredWarnings(at(m.closes), [m]).join(), /has passed/);
  assert.deepEqual(problemsIn(m, at(m.closes) + 86_400), []);
  for (const w of expiredWarnings(NOW)) console.log(`WARNING: ${w}`);
});

test("only Chainlink settles: the others are where the result comes from", () => {
  for (const m of MARKET_LIST) assert.match(m.short, /^Result from /, m.key);
});

test("each rule fits in the contract, names the deadline and says the full stake comes back", () => {
  for (const m of MARKET_LIST) {
    assert.ok(Buffer.byteLength(fullRule(m)) <= TEXT_MAX, m.key);
    assert.match(fullRule(m), /No result by \d+ \w+ \d{4}, \d\d:\d\d UTC: everyone gets their full stake back\./, m.key);
    if (m.country) assert.ok(fullRule(m).endsWith(`Place: ${m.country}.`), m.key);
  }
});

test("every picture exists, and every market is under a filter", () => {
  for (const m of MARKET_LIST) {
    if (typeof m.picture === "string") assert.ok(fs.existsSync(path.join(ART, `${m.picture}.svg`)), m.key);
    else assert.ok(m.picture.names.every((n) => n.length <= 9), `${m.key}: a name is too long for its button`);
    const group = groupOf(listedPreview(m.key)!);
    assert.ok(((m.where === "local" ? PLACES : WORLD_TOPICS) as readonly string[]).includes(group), `${m.key}: ${group}`);
    assert.ok(isPreviewKey(m.key));
  }
  for (const c of COINS) assert.ok(fs.existsSync(path.join(ART, `${c.art}.svg`)), c.coin);
});

test("numbers that change are saved with a date, and football calls close before kick-off", () => {
  for (const m of MARKET_LIST.filter((x) => x.topic === "AI" && typeof x.picture === "object" || /table$/.test(x.short) || x.topic === "Internet")) assert.match(m.rule, /dated copy/, m.key);
  for (const m of MARKET_LIST.filter((x) => x.short === "Result from Spotify")) assert.match(m.rule, /same minute/, m.key);
  for (const m of MARKET_LIST.filter((x) => / v /.test(x.title))) assert.ok(at(m.known) - at(m.closes) === 2 * 3600, m.key);
});

test("a short warning when fewer than 8 Real World or 4 Local markets are left", () => {
  const some = (where: Listed["where"], n: number): Listed[] => Array.from({ length: n }, (_, i) => ({ ...get(MARKET_LIST[0].key), key: `${where}-${i}`, where, closes: "2027-01-30T17:00Z" }));
  assert.deepEqual(lowWarnings(THEN, 6, [...some("real-world", 2), ...some("local", 4)]), []);
  assert.deepEqual(lowWarnings(THEN, 6, [...some("real-world", 1), ...some("local", 3)]), [
    "Only 7 Real World markets left. Add new ones: docs/ADD_A_MARKET.md",
    "Only 3 Local markets left. Add new ones: docs/ADD_A_MARKET.md",
  ]);
  assert.deepEqual(marketsLeft(at("2028-01-01T00:00Z")), { "real-world": 0, local: 0 });
  for (const w of lowWarnings(NOW, COINS.length)) console.log(`WARNING: ${w}`);
});
