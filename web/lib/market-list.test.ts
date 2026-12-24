// The list of Real World and Local markets (lib/market-list.ts).  Run:  node --test lib/market-list.test.ts
// When a market is over it only prints a warning that says which entry to delete.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { at, expiredWarnings, fullRule, lowWarnings, marketsLeft, problemsIn, staleWarnings, TEXT_MAX } from "./market-check.ts";
import { COINS, COINS_CHECKED, HOME_FIRST, MARKET_LIST, METALS, WEEKLY, type Listed } from "./market-list.ts";
import { groupOf, isPreviewKey, metalDay, metalDays, nextWeek, previewsNow, PLACES, PREVIEW_KEYS, WORLD_TOPICS } from "./previews.ts";

const ART = path.resolve(import.meta.dirname, "..", "public", "art");
const USDC = 68_698_532_997; // Circle's number on 24 December 2026
const NOW = Date.now() / 1000;
const get = (key: string) => MARKET_LIST.find((m) => m.key === key)!;
const EVERY: readonly Listed[] = [...MARKET_LIST, ...WEEKLY.map((w) => w.make(nextWeek(NOW), USDC)), ...METALS.map((m) => m.make(metalDays(NOW), 42.66))];
const THEN = at("2026-12-24T12:00Z"); // the day the first list was made, for the tests that change a market

test("every market is complete", () => {
  assert.deepEqual(EVERY.flatMap((m) => problemsIn(m, NOW)), []);
  assert.equal(new Set(PREVIEW_KEYS).size, PREVIEW_KEYS.length, "two markets have the same key");
});

test("the weekly markets move on by themselves: always a full week from Monday to Sunday, at least a day away", () => {
  for (let now = THEN; now < at("2028-03-01T00:00Z"); now += 86_400 / 2 + 977) {
    const w = nextWeek(now);
    assert.equal(new Date(w.start).getUTCDay(), 1, w.start);
    assert.ok(at(w.start) - now >= 86_400 && at(w.start) - now <= 8 * 86_400 && at(w.closes) > now, w.start);
    assert.deepEqual(WEEKLY.flatMap((x) => problemsIn(x.make(w, USDC), now)), [], w.start);
    for (const x of WEEKLY) assert.ok(Buffer.byteLength(fullRule(x.make(w, USDC))) <= TEXT_MAX, x.key);
  }
  const w = nextWeek(THEN);
  assert.deepEqual([w.from, w.to, w.friday, w.closes, w.end], ["28 Dec", "3 Jan", "1 Jan", "2026-12-27T22:00Z", "2027-01-04T00:00Z"]);
});

test("the metal markets move on by themselves, and never start or end on a weekend, a holiday or a short day", () => {
  // public holidays in the United States and England, from their calendars, and the short days around Christmas and Thanksgiving
  const shut = "2026-12-24 2026-12-25 2026-12-28 2026-12-31 2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-03-29 2027-05-03 2027-05-31 2027-06-18 2027-07-05 2027-08-30 2027-09-06 2027-11-25 2027-11-26 2027-12-24 2027-12-27 2027-12-28 2027-12-31 2028-01-03 2028-01-17 2028-02-21 2028-04-14 2028-04-17 2028-05-01 2028-05-29 2028-06-19 2028-07-04 2028-08-28 2028-09-04 2028-11-23 2028-11-24".split(" ");
  for (const d of shut) assert.ok(!metalDay(at(`${d}T17:00Z`)), d);
  for (const d of ["2026-12-29", "2027-01-04", "2027-01-08", "2027-03-25", "2027-06-21", "2027-11-24", "2028-04-13"]) assert.ok(metalDay(at(`${d}T17:00Z`)), d);
  for (let now = THEN; now < at("2028-12-01T00:00Z"); now += 86_400 / 2 + 977) {
    const d = metalDays(now);
    for (const t of [d.start, d.end, d.dayAt]) {
      assert.ok(![0, 6].includes(new Date(t).getUTCDay()) && !shut.includes(t.slice(0, 10)), t);
      assert.ok(t.endsWith("T17:00Z"), t);
    }
    assert.ok(at(d.closes) > now && at(d.dayCloses) > now && at(d.start) - now <= 22 * 86_400, d.start);
    assert.ok(at(d.end) - at(d.start) >= 2 * 86_400 && at(d.end) - at(d.start) <= 4 * 86_400, d.start);
    for (const m of METALS) assert.deepEqual(problemsIn(m.make(d, 42.66), now), [], `${m.key} ${d.start}`);
  }
  // Christmas week has only two open days, so it is left out; Good Friday ends its week on Thursday
  const d = metalDays(THEN);
  assert.deepEqual([d.from, d.to, d.closes, d.day, d.dayCloses], ["4 Jan", "8 Jan", "2027-01-04T15:00Z", "29 Dec", "2026-12-28T17:00Z"]);
  assert.deepEqual([metalDays(at("2027-03-19T12:00Z")).from, metalDays(at("2027-03-19T12:00Z")).to], ["22 Mar", "25 Mar"]);
});

test("both metals use the same source and the same times, and the rule says the price, the tie and what happens without one", () => {
  for (const m of METALS.map((x) => x.make(metalDays(THEN), 42.66))) {
    assert.match(m.rule, /last (Chainlink XAG\/USD )?price (on Polygon )?at or before/, m.key);
    assert.match(m.trouble, /more than 1 hour old.*stake back/, m.key);
    assert.ok(m.tie, m.key);
  }
  const race = METALS.find((m) => m.key === "gold-or-silver")!.make(metalDays(THEN), null);
  assert.match(race.rule, /XAU\/USD \(gold\) and XAG\/USD \(silver\) prices on Polygon/);
  assert.equal(METALS.find((m) => m.key === "silver")!.make(metalDays(THEN), 42.66).title, "Silver at $42.50 or higher on 29 Dec?");
});

test("Local: only the three countries, by closing time", () => {
  const local = previewsNow(THEN, {}).filter((p) => p.where === "local");
  assert.deepEqual(new Set(local.map((p) => p.country)), new Set(PLACES));
  assert.deepEqual(local.map((p) => p.closes), local.map((p) => p.closes).sort((a, b) => a - b));
});

test("the chosen first turns name markets that exist", () => {
  const all = new Set(PREVIEW_KEYS);
  const gone = HOME_FIRST.flat().filter((k) => !all.has(k));
  if (gone.length) console.log(`WARNING: HOME_FIRST names markets that are no longer in the list: ${gone.join(", ")}`);
});

test("the page title and the share text name no country", () => {
  const layout = fs.readFileSync(path.resolve(import.meta.dirname, "..", "app", "layout.tsx"), "utf8");
  for (const name of ["TITLE", "DESCRIPTION"]) {
    const text = new RegExp(`const ${name} = "([^"]+)"`).exec(layout)?.[1];
    assert.ok(text, name);
    assert.doesNotMatch(text, /Nigeria|Lagos|Africa|United States|America|\bUS\b|United Kingdom|\bUK\b|Brit/i);
  }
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
    [{ lastChecked: undefined }, /last checked/],
    [{ lastChecked: "24 Dec 2026" }, /last checked/],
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

test("a warning when the last check is older than 14 days, only for markets still on the site", () => {
  const m = { key: "a", closes: "2027-03-01T00:00Z", lastChecked: "2026-12-24" };
  assert.deepEqual(staleWarnings(at("2027-01-07T00:00Z"), [m]), []);
  assert.match(staleWarnings(at("2027-01-07T00:01Z"), [m]).join(), /a: last checked on 2026-12-24, .*before it takes real money/);
  assert.deepEqual(staleWarnings(at("2027-03-01T00:00Z"), [m]), []);
  const coins = COINS.map((c) => ({ key: c.key, closes: "2999-01-01T00:00Z", lastChecked: COINS_CHECKED })); // they never end
  assert.match(COINS_CHECKED, /^\d{4}-\d\d-\d\d$/);
  for (const w of staleWarnings(NOW, [...EVERY, ...coins])) console.log(`WARNING: ${w}`);
});

test("a market with one source says so: only that page, the exact time, a dated copy, and the stake back", () => {
  for (const key of ["fear-and-greed", "arc-defi-total"]) {
    const m = get(key);
    if (!m) continue; // over and deleted
    assert.match(fullRule(m), /Only this page counts, read at \d\d:\d\d UTC on \d+ \w+ \d{4}\. A dated copy of the page is saved/, key);
    assert.match(fullRule(m), /cannot be read by the deadline, there is no result and everyone gets their full stake back/, key);
    assert.ok(m.rule.includes(`${m.result.slice(11, 16)} UTC on ${new Date(m.result).getUTCDate()} `), key);
  }
});

test("only Chainlink settles: the others are where the result comes from", () => {
  for (const m of EVERY) assert.match(m.short, /^Result from /, m.key);
});

test("each rule fits in the contract, names the deadline and says the full stake comes back", () => {
  for (const m of EVERY) {
    assert.ok(Buffer.byteLength(fullRule(m)) <= TEXT_MAX, m.key);
    assert.match(fullRule(m), /No result by \d+ \w+ \d{4}, \d\d:\d\d UTC: everyone gets their full stake back\./, m.key);
    if (m.country) assert.ok(fullRule(m).endsWith(`Place: ${m.country}.`), m.key);
  }
});

test("every picture exists, and every market is under a filter", () => {
  for (const m of EVERY) {
    if (typeof m.picture === "string") assert.ok(fs.existsSync(path.join(ART, `${m.picture}.svg`)), m.key);
    else assert.ok(m.picture.names.every((n) => n.length <= 11), `${m.key}: a name is too long for its button`);
    const group = groupOf(m);
    assert.ok(((m.where === "local" ? PLACES : WORLD_TOPICS) as readonly string[]).includes(group), `${m.key}: ${group}`);
    assert.ok(isPreviewKey(m.key));
  }
  for (const c of COINS) assert.ok(fs.existsSync(path.join(ART, `${c.art}.svg`)), c.coin);
});

test("numbers that change are saved with a date, and football calls close before kick-off", () => {
  for (const m of EVERY.filter((x) => (x.topic === "Crypto" && x.key !== "eth-or-sol") || x.topic === "AI" && typeof x.picture === "object" || /table$/.test(x.short) || x.topic === "Internet")) assert.match(m.rule, /dated copy/, m.key);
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
  for (const w of lowWarnings(NOW, COINS.length + WEEKLY.length + METALS.length)) console.log(`WARNING: ${w}`);
});
